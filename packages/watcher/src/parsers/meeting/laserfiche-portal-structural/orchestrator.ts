import { additionalDocumentsItems } from "../../additional-documents.js";
import {
  LaserficheLayout,
  laserficheMeetingKeyType,
  laserficheRecordsDate,
  MeetingType,
  meetingTypeNamed,
  OPEN_DOWNLOAD_ACCESS,
  parseLaserfichePortalSourceConfig,
  recordedMinutesSittings,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { NO_PRINTED_AGENDA, printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import { createRealLaserfichePortalClient } from "../../../clients/laserfiche-portal/client.js";
import { createRealOpenCitiesClient } from "../../../clients/opencities/client.js";
import {
  LaserficheDocumentRole,
  namesLaserficheAgenda,
  readLaserficheMeetings,
} from "../../../clients/laserfiche-portal/meetings.js";
import {
  laserficheEntryPartsReader,
  withLaserficheEntryParts,
  type LaserficheEntryPartsReader,
} from "../../../clients/laserfiche-portal/entry-parts.js";
import { readLaserficheItems, reportOwnName } from "../../../clients/laserfiche-portal/items.js";
import type { LaserficheDatedDocumentsConfig, ParsedAgendaItem, ParsedMeeting } from "@councilalerts/civic-sources";
import type { PrintedAgenda } from "../../agenda-pdf/printed-notice.js";
import type { LaserficheDocument, LaserfichePortalClient } from "../../../clients/laserfiche-portal/client.js";
import type { LaserficheMeeting, LaserficheReportYear } from "../../../clients/laserfiche-portal/meetings.js";
import type { OpenCitiesClient } from "../../../clients/opencities/client.js";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  realSleep,
  requireIndex,
} from "@councilalerts/shared";

import type { ParserContext } from "../../registry.js";
import {
  PlatformOmissionReason,
  type ListedPlatformFile,
  type MeetingDraft,
  type PlatformAdapter,
  type PlatformOmission,
  type PlatformPolicy,
  type PlatformResolution,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

import { documentAttachment, rawListedDocument } from "./attachment.js";
import { parseLaserficheMeetingFolders } from "./meeting-folders.js";
import { placeStampedRecords, readMinutesRecords } from "./stamped-minutes.js";

const log = createStructuredLogger("watcher");

const MEETING_KEY_TYPE = laserficheMeetingKeyType(LaserficheLayout.DatedDocuments);

const HOSTED_AGENDA = "Agenda";

const HOSTED_MINUTES = "Minutes";

async function readReportYears(
  client: LaserfichePortalClient,
  config: LaserficheDatedDocumentsConfig,
  floor: string | null,
): Promise<readonly LaserficheReportYear[]> {
  const years: LaserficheReportYear[] = [];
  for (const year of await client.listFolder(config.reportFolderId)) {
    if (year.isFolder && floor !== null && /^\d{4}$/.test(year.name) && year.name < floor.slice(0, 4)) {
      continue;
    }
    if (year.isFolder) {
      years.push({ year, entries: await client.listFolder(year.id) });
    } else {
      log("warn", `laserfiche-portal[${config.jurisdiction}]: passed over "${year.name}", a document beside the report years`);
    }
  }
  return years;
}

async function readFiledAgenda(
  client: LaserfichePortalClient,
  agendas: readonly LaserficheDocument[],
): Promise<{ readonly document: LaserficheDocument; readonly printed: PrintedAgenda } | null> {
  let first: { readonly document: LaserficheDocument; readonly printed: PrintedAgenda } | null = null;
  for (const document of agendas) {
    const printed = await client.readAgenda(document.entry);
    if (printed.items.length > 0 || printed.notice !== null) {
      return { document, printed };
    }
    first ??= { document, printed };
  }
  return first;
}

async function draftMeeting(
  client: LaserfichePortalClient,
  meeting: LaserficheMeeting,
  reports: readonly LaserficheDocument[],
  config: LaserficheDatedDocumentsConfig,
  host: OpenCitiesClient | null,
  policy: PlatformPolicy,
  entryParts: LaserficheEntryPartsReader,
): Promise<MeetingDraft | PlatformOmission> {
  const agendas = meeting.documents.filter((d) => d.role === LaserficheDocumentRole.Agenda).map((d) => d.document);
  const minutesRecords = meeting.documents.filter((d) => d.role === LaserficheDocumentRole.Minutes);
  const itemReading = readLaserficheItems(reports, reportOwnName);
  if (itemReading.notDocuments.length > 0) {
    log(
      "info",
      `laserfiche-portal[${config.jurisdiction}]: set aside ${String(itemReading.notDocuments.length)} of ${String(reports.length)} reports of ${meeting.key} as not documents`,
    );
  }
  const filedAgenda =
    agendas.length === 0 ? itemReading.unnumbered.find((r) => namesLaserficheAgenda(r.entry.name)) : undefined;
  const candidates = filedAgenda === undefined ? agendas : [filedAgenda];
  const filedRead = itemReading.items.length > 0 ? null : await readFiledAgenda(client, candidates);
  const agendaDocument = filedRead?.document ?? candidates[0];
  const hosted = agendaDocument === undefined && host !== null ? await host.fetchMeetingPage(meeting.date) : null;
  if (
    agendaDocument === undefined &&
    minutesRecords.length === 0 &&
    meeting.reportFolderIds.length === 0 &&
    hosted === null &&
    meetingTypeNamed(meeting.name) === null
  ) {
    log(
      "info",
      `laserfiche-portal[${config.jurisdiction}]: ${meeting.key} dates only "${meeting.name}" and no agenda, minutes, report folder or host page; no meeting`,
    );
    return {
      name: meeting.name,
      date: meeting.date,
      keys: [{ keyType: MEETING_KEY_TYPE, keyValue: meeting.key }],
      reason: PlatformOmissionReason.NoPublishedMeeting,
    };
  }
  const { minutes, stamped, firstPage: minutesFirstPage } = await readMinutesRecords(client, minutesRecords);
  const stampedRecords = new Set(stamped.map((s) => s.record));
  const hostedFiles = (heading: string): readonly string[] => hosted?.groups.find((g) => g.heading === heading)?.urls ?? [];
  const [hostedAgenda] = hostedFiles(HOSTED_AGENDA);
  const [hostedMinutes] = minutes === undefined ? hostedFiles(HOSTED_MINUTES) : [];
  const printed =
    itemReading.items.length > 0
      ? NO_PRINTED_AGENDA
      : filedRead !== null
        ? filedRead.printed
        : host !== null && hostedAgenda !== undefined
          ? await host.readAgenda(hostedAgenda)
          : minutes !== undefined
            ? await client.readAgenda(minutes.document.entry)
            : NO_PRINTED_AGENDA;
  const further = [
    ...meeting.documents
      .filter((d) => d.document !== agendaDocument && d !== minutes && !stampedRecords.has(d))
      .map((d) => documentAttachment(client.documentUrl(d.document.entry), d.document.entry.name, client.documentAccess, policy)),
    ...itemReading.unnumbered
      .filter((r) => r !== filedAgenda)
      .map((r) => documentAttachment(client.documentUrl(r.entry), r.entry.name, client.documentAccess, policy)),
    ...(hosted?.groups ?? [])
      .filter((g) => g.heading !== HOSTED_AGENDA && g.heading !== HOSTED_MINUTES)
      .flatMap((g) => g.urls.map((url) => documentAttachment(url, g.heading, OPEN_DOWNLOAD_ACCESS, policy))),
  ];
  const placement = placeStampedRecords(
    [
      ...itemReading.items.map((item) => ({
        number: item.number,
        title: item.title,
        section: null,
        action: null,
        description: null,
        attachments: item.reports.map((r) => documentAttachment(client.documentUrl(r.entry), r.entry.name, client.documentAccess, policy)),
      })),
      ...printed.items,
    ],
    stamped.map((s) => ({
      item: s.item,
      attachment: documentAttachment(client.documentUrl(s.record.document.entry), s.record.document.entry.name, client.documentAccess, policy),
    })),
  );
  const items: readonly ParsedAgendaItem[] = [
    ...placement.items,
    ...additionalDocumentsItems([...further, ...placement.unplaced]),
  ];
  const home = meeting.reportFolderIds[0] ?? requireIndex(meeting.documents, 0, `meeting ${meeting.key}`).document.folderId;
  const agendaUrl = agendaDocument === undefined ? hostedAgenda ?? null : client.documentUrl(agendaDocument.entry);
  const minutesUrl = minutes === undefined ? hostedMinutes ?? null : client.documentUrl(minutes.document.entry);
  const minutesAlreadyRead =
    itemReading.items.length === 0 &&
    filedRead === null &&
    (host === null || hostedAgenda === undefined) &&
    minutes !== undefined;
  const printedEvidence = printedMeetingEvidence(printed);
  let sitting = printedEvidence.sitting;
  if (
    sitting === null &&
    printedEvidence.notice === null &&
    (hosted === null || hosted.meetingType === null) &&
    meetingTypeNamed(meeting.typeName) === null
  ) {
    if (minutesFirstPage !== null) {
      const firstPageSittings = recordedMinutesSittings([{ pageNumber: 1, content: minutesFirstPage }]);
      if (firstPageSittings.includes(MeetingType.Regular)) {
        sitting = MeetingType.Regular;
      }
    }
    if (sitting === null && minutes !== undefined && !minutesAlreadyRead) {
      sitting = (await client.readAgenda(minutes.document.entry)).sitting;
    }
    if (sitting === null && agendaDocument !== undefined && filedRead === null) {
      sitting = (await client.readAgenda(agendaDocument.entry)).sitting;
    }
  }
  const listedFiles: ListedPlatformFile[] = [
    ...(agendaUrl === null
      ? []
      : [rawListedDocument(agendaUrl, agendaDocument === undefined ? HOSTED_AGENDA : agendaDocument.entry.name, agendaDocument === undefined ? OPEN_DOWNLOAD_ACCESS : client.documentAccess)]),
    ...(minutesUrl === null
      ? []
      : [rawListedDocument(minutesUrl, minutes === undefined ? HOSTED_MINUTES : minutes.document.entry.name, minutes === undefined ? OPEN_DOWNLOAD_ACCESS : client.documentAccess)]),
    ...placement.items.flatMap((item): readonly ListedPlatformFile[] => item.attachments.map((file) => ({ kind: "parsed", file }))),
    ...further.map((file): ListedPlatformFile => ({ kind: "parsed", file })),
    ...placement.unplaced.map((file): ListedPlatformFile => ({ kind: "parsed", file })),
  ];
  return {
    meeting: {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      platform: MeetingPlatform.LaserfichePortal,
      date: meeting.date,
      startTime: null,
      location: null,
      name: meeting.name,
      agendaUrl: agendaUrl ?? client.folderUrl(home),
      agendaExtractUrl: agendaUrl,
      minutesUrl,
      videoUrl: null,
      platformKeys: [{ keyType: MEETING_KEY_TYPE, keyValue: meeting.key }],
      agendaItems: items,
      minutesText: null,
      unplacedDocuments: printed.unplaced ?? Object.freeze([]),
      unservedDocuments: [],
      itemsDeferTo: config.itemsDeferTo,
      distinctFrom: [],
      documentAccess: agendaDocument !== undefined || minutes !== undefined ? client.documentAccess : OPEN_DOWNLOAD_ACCESS,
      videoPassword: "",
      scheduled: false,
      scheduledLinks: null,
    },
    typeEvidence: {
      name: meeting.typeName,
      declared: hosted === null ? null : hosted.meetingType,
      cancelled: false,
      printedNotice: { notice: printedEvidence.notice, sitting },
      comment: null,
      fileSuffix: meeting.fileSuffix,
      bodyLabel: null,
      bodyName: null,
    },
    listedFiles: { kind: "read", files: listedFiles, omissions: [] },
    afterFinalize: (built) => withLaserficheEntryParts(built, entryParts),
  };
}

function meetingDate(meeting: LaserficheMeeting): string {
  return meeting.date;
}

export const LASERFICHE_DATED_DOCUMENTS_ADAPTER: PlatformAdapter<LaserficheMeeting> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseLaserfichePortalSourceConfig(sourceConfig);
    if (config.layout !== LaserficheLayout.DatedDocuments) {
      throw new Error(`LASERFICHE_DATED_DOCUMENTS_LAYOUT_REQUIRED: got ${config.layout}`);
    }
    const client = createRealLaserfichePortalClient(config.jurisdiction, config.baseUrl, config.repo, ctx.httpClient, ctx.wafFiles, realSleep);
    const host = config.agendaHost === null ? null : createRealOpenCitiesClient(config.agendaHost, ctx.httpClient);
    const entryParts = laserficheEntryPartsReader(
      config.jurisdiction,
      ctx.httpClient,
      ctx.wafFiles,
      ctx.getWholeRenderRefusals,
    );
    const documents: LaserficheDocument[] = [];
    for (const folderId of config.documentFolderIds) {
      documents.push(...(await client.walkDocuments(folderId)));
    }
    const reading = readLaserficheMeetings(documents, await readReportYears(client, config, ctx.archiveFloorDate));
    const recorded = reading.meetings.filter((m) => laserficheRecordsDate(config, m.date));
    for (const path of reading.passedOver) {
      log("warn", `laserfiche-portal[${config.jurisdiction}]: passed over "${path}", which no name dates`);
    }
    log(
      "info",
      `laserfiche-portal[${config.jurisdiction}]: set aside ${String(reading.notDocuments.length)} of ${String(documents.length)} documents as not documents`,
    );

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: recorded,
      observation: summarizeSourceObservation(recorded, meetingDate, null),
      dateOf: meetingDate,
      membersOf: (m) => [knownPlatformKeyMember(MEETING_KEY_TYPE, m.key)],
      reread: () => false,
      prepare: async ({ unseen }): Promise<PlatformResolution<LaserficheMeeting>> => {
        const reportsByKey = new Map<string, readonly LaserficheDocument[]>();
        const walkReportsOnce = async (meeting: LaserficheMeeting): Promise<readonly LaserficheDocument[]> => {
          const cached = reportsByKey.get(meeting.key);
          if (cached !== undefined) return cached;
          const reports: LaserficheDocument[] = [];
          for (const folderId of meeting.reportFolderIds) {
            reports.push(...(await client.walkDocuments(folderId)));
          }
          reportsByKey.set(meeting.key, reports);
          return reports;
        };
        for (const meeting of unseen) {
          await walkReportsOnce(meeting);
        }
        return {
          entries: unseen,
          after: null,
          finish: null,
          supplemental: [],
          read: async (meeting): Promise<MeetingDraft | PlatformOmission> =>
            draftMeeting(client, meeting, await walkReportsOnce(meeting), config, host, policy, entryParts),
        };
      },
    };
  },
};

export const parseLaserficheDatedDocuments = buildPlatformParser(LASERFICHE_DATED_DOCUMENTS_ADAPTER);

export async function parseLaserfichePortalStructural(
  sourceConfig: Record<string, unknown>,
  ctx: ParserContext,
): Promise<readonly ParsedMeeting[]> {
  const config = parseLaserfichePortalSourceConfig(sourceConfig);
  return config.layout === LaserficheLayout.DatedDocuments
    ? parseLaserficheDatedDocuments(sourceConfig, ctx)
    : parseLaserficheMeetingFolders(sourceConfig, ctx);
}
