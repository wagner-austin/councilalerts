import { AgendaCenterFileKind } from "../../../clients/civicplus-agendacenter/urls.js";
import { createRealCivicPlusAgendaCenterClient } from "../../../clients/civicplus-agendacenter/client.js";
import { createRealLaserfichePortalClient } from "../../../clients/laserfiche-portal/client.js";
import {
  isNoticePosting,
  OPEN_DOWNLOAD_ACCESS,
  parseCivicPlusAgendaCenterSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import type { AgendaCenterRow } from "../../../clients/civicplus-agendacenter/listing.js";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
  realSleep,
  type PlatformKey,
} from "@councilalerts/shared";
import type {
  ListedPlatformFile,
  MeetingDraft,
  MeetingTypeEvidence,
  PlatformAdapter,
  PlatformPolicy,
  PlatformResolution,
  RawPlatformFile,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import { readMinutesHost } from "../hosted-minutes.js";
import { meetingDocumentsItem } from "./documents-item.js";

const log = createStructuredLogger("watcher");

const CANCELLATION_NOTICE_TITLE: RegExp = /\bcancellation\s+notice\b/i;

function rowTypeEvidence(
  name: string,
  cancelled: boolean,
  printedNotice: MeetingTypeEvidence["printedNotice"],
): MeetingTypeEvidence {
  return {
    name,
    declared: null,
    cancelled,
    printedNotice,
    comment: null,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: null,
  };
}

function cancelledSittingsOf(
  rows: readonly AgendaCenterRow[],
  resolveType: PlatformPolicy["meetingType"],
): ReadonlySet<string> {
  const cancelled = new Set<string>();
  for (const row of rows) {
    if (!CANCELLATION_NOTICE_TITLE.test(row.title)) continue;
    const sitting = resolveType(rowTypeEvidence(row.title.replace(/\bcancellation\s+notice\b/gi, ""), false, null));
    cancelled.add(`${row.date}|${sitting}`);
  }
  return cancelled;
}

function rowKeys(row: AgendaCenterRow): readonly PlatformKey[] {
  return [{ keyType: PlatformKeyType.CivicplusMeetingId, keyValue: String(row.agendaId) }];
}

function memberOf(row: AgendaCenterRow): string {
  return knownPlatformKeyMember(PlatformKeyType.CivicplusMeetingId, String(row.agendaId));
}

function rawListedFile(url: string, title: string): ListedPlatformFile {
  const file: RawPlatformFile = {
    url,
    classificationUrl: url,
    title,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  return { kind: "raw", file };
}

export const CIVICPLUS_ADAPTER: PlatformAdapter<AgendaCenterRow> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseCivicPlusAgendaCenterSourceConfig(sourceConfig);
    const http = ctx.httpClient;
    const client = createRealCivicPlusAgendaCenterClient(config.baseUrl, config.jurisdiction, http);
    const lastMeetingDate = config.lastMeetingDate;
    const rows = (await client.fetchMeetings(config.agendaCenterCategoryId)).filter(
      (row) => (lastMeetingDate === null || row.date <= lastMeetingDate) && !isNoticePosting(row.title),
    );
    const cancelledSittings = cancelledSittingsOf(rows, policy.meetingType);

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: rows,
      observation: summarizeSourceObservation(rows, (row) => row.date, null),
      dateOf: (row) => row.date,
      membersOf: (row) => [memberOf(row)],
      reread: () => false,
      prepare: async ({ known: knownKeys, floor, unseen }): Promise<PlatformResolution<AgendaCenterRow>> => {
        const awaiting =
          config.minutesHost === null
            ? null
            : await ctx.getPlatformKeysAwaitingMinutes(config.jurisdiction, config.bodySlug);
        const settledAwaiting =
          awaiting === null
            ? []
            : rows.filter((row) => knownKeys.has(memberOf(row)) && row.minutesFileKey === null && awaiting.has(memberOf(row)));
        const { meetingMinutes, documentAccessFor, due, unlisted } = await readMinutesHost(
          config.minutesHost,
          (host) => createRealLaserfichePortalClient(config.jurisdiction, host.baseUrl, host.repo, http, ctx.wafFiles, realSleep),
          {
            jurisdiction: config.jurisdiction,
            bodySlug: config.bodySlug,
            listed: rows,
            settledAwaiting,
            heldMinutes: () => ctx.getHeldMinutesUrls(config.jurisdiction, config.bodySlug),
            kindOf: (row) => policy.meetingType(rowTypeEvidence(row.title, false, null)),
            keysOf: rowKeys,
            floor,
            through: lastMeetingDate,
            knownKeys,
          },
        );
        log(
          "info",
          `[civicplus-structural] ${config.jurisdiction}/${config.bodySlug}: ${String(rows.length)} rows listed, ` +
            `${String(rows.length - unseen.length)} settled, ` +
            `${String(due.length)} settled meetings re-read for minutes the host now names ` +
            `(${String(settledAwaiting.length)} awaiting minutes; a host owning the minutes also re-reads those holding another link), ` +
            `${String(unlisted.length)} unlisted meetings the host files minutes for, ` +
            `${String(unseen.length + due.length + unlisted.length)} emitted`,
        );
        return {
          entries: [...unseen, ...due],
          after: null,
          finish: null,
          supplemental: unlisted,
          read: async (row): Promise<MeetingDraft> => {
            const agendaUrl = client.fileUrl(AgendaCenterFileKind.Agenda, row.agendaFileKey);
            const printed = await client.readAgenda(agendaUrl);
            const printedEvidence = printedMeetingEvidence(printed);
            const baseType = policy.meetingType(rowTypeEvidence(row.title, false, printedEvidence));
            const typeEvidence = rowTypeEvidence(
              row.title,
              cancelledSittings.has(`${row.date}|${baseType}`),
              printedEvidence,
            );
            const meetingType = policy.meetingType(typeEvidence);
            const minutesUrl = meetingMinutes(
              row.minutesFileKey === null ? null : client.fileUrl(AgendaCenterFileKind.Minutes, row.minutesFileKey),
              row.date,
              meetingType,
            );
            const listedFiles: ListedPlatformFile[] = [
              rawListedFile(agendaUrl, row.title),
              ...(minutesUrl === null ? [] : [rawListedFile(minutesUrl, "Minutes")]),
            ];
            return {
              meeting: {
                jurisdiction: config.jurisdiction,
                bodySlug: config.bodySlug,
                platform: MeetingPlatform.Civicplus,
                date: row.date,
                startTime: null,
                location: null,
                name: row.title,
                agendaUrl,
                agendaExtractUrl: agendaUrl,
                minutesUrl,
                videoUrl: null,
                platformKeys: rowKeys(row),
                agendaItems: [...printed.items, meetingDocumentsItem(agendaUrl, row.title, policy)],
                itemsDeferTo: config.itemsDeferTo,
                minutesText: null,
                unplacedDocuments: printed.unplaced,
                unservedDocuments: [],
                distinctFrom: [],
                documentAccess: documentAccessFor(minutesUrl, OPEN_DOWNLOAD_ACCESS),
                videoPassword: "",
                scheduled: false,
                scheduledLinks: null,
              },
              typeEvidence,
              listedFiles: { kind: "read", files: listedFiles, omissions: [] },
              afterFinalize: null,
            };
          },
        };
      },
    };
  },
};

export const parseCivicPlusStructural = buildPlatformParser(CIVICPLUS_ADAPTER);
