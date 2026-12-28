import {
  listedRecording,
  OPEN_DOWNLOAD_ACCESS,
  parseEScribeSourceConfig,
  summarizeSharedArchiveObservation,
} from "@councilalerts/civic-sources";
import type { EScribeSourceConfig } from "@councilalerts/civic-sources";
import {
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
  realSleep,
} from "@councilalerts/shared";
import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import type { PrintedAgenda } from "../../agenda-pdf/printed-notice.js";
import { unplacedDocuments } from "../../unplaced-documents.js";
import { createRealEScribeClient } from "../../../clients/escribe/client.js";
import type { EScribeAgendaPage, EScribeClient } from "../../../clients/escribe/client.js";
import type { EScribeDocument, EScribeMeeting } from "../../../clients/escribe/decode.js";
import type {
  ListedPlatformFile,
  MeetingDraft,
  PlatformAdapter,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

const HTML_FORMAT = "HTML";

const PDF_FORMAT = ".pdf";

const VIDEO_TYPE = "Video";

const ADDITIONAL_TYPE = "AdditionalDocuments";

const CANCELLATION_TITLE = /\bcancell?ation\b/i;

export interface PublishedEScribeMeeting {
  readonly meeting: EScribeMeeting;
  readonly first: EScribeDocument;
}

function documentOf(meeting: EScribeMeeting, type: string, format: string): EScribeDocument | undefined {
  return meeting.documents.find((d) => d.type === type && d.format === format);
}

function extractableOf(meeting: EScribeMeeting, type: string): EScribeDocument | undefined {
  return documentOf(meeting, type, PDF_FORMAT) ?? documentOf(meeting, type, HTML_FORMAT);
}

function cancellationNotice(meeting: EScribeMeeting): EScribeDocument | undefined {
  return meeting.documents.find((d) => d.format === PDF_FORMAT && CANCELLATION_TITLE.test(d.title));
}

function meetingRecording(meeting: EScribeMeeting, client: EScribeClient): string | null {
  const video = meeting.documents.find((d) => d.type === VIDEO_TYPE);
  return video === undefined ? null : client.resolveUrl(video.href);
}

function rawDocument(document: EScribeDocument, client: EScribeClient): ListedPlatformFile {
  const url = client.resolveUrl(document.href);
  return {
    kind: "raw",
    file: {
      url,
      classificationUrl: url,
      title: document.title,
      pages: null,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    },
  };
}

async function readAgenda(
  meeting: EScribeMeeting,
  client: EScribeClient,
): Promise<{ readonly page: EScribeAgendaPage } | { readonly printed: PrintedAgenda } | null> {
  const rendered = documentOf(meeting, "Agenda", HTML_FORMAT);
  if (rendered !== undefined) {
    return { page: await client.fetchAgendaPage(rendered.href) };
  }
  const pdf = documentOf(meeting, "Agenda", PDF_FORMAT);
  return pdf === undefined ? null : { printed: await client.fetchAgendaPdf(pdf.href) };
}

function buildMeetingDraft(
  meeting: EScribeMeeting,
  first: EScribeDocument,
  read: { readonly page: EScribeAgendaPage } | { readonly printed: PrintedAgenda } | null,
  config: EScribeSourceConfig,
  client: EScribeClient,
): MeetingDraft {
  const notice = cancellationNotice(meeting);
  const agenda = documentOf(meeting, "Agenda", PDF_FORMAT) ?? notice ?? documentOf(meeting, "Agenda", HTML_FORMAT);
  const rendered = documentOf(meeting, "Agenda", HTML_FORMAT);
  const minutes = extractableOf(meeting, "PostMinutes");
  const additional = meeting.documents.filter((d) => d.type === ADDITIONAL_TYPE && d !== agenda);
  const readItems = read === null ? [] : "page" in read ? read.page.items : read.printed.items;
  const reference = rendered ?? agenda ?? first;
  const listedFiles: ListedPlatformFile[] = [
    ...(agenda === undefined ? [] : [rawDocument(agenda, client)]),
    ...(minutes === undefined ? [] : [rawDocument(minutes, client)]),
    ...additional.map((d) => rawDocument(d, client)),
    ...(read !== null && "page" in read ? read.page.documents.map((file): ListedPlatformFile => ({ kind: "parsed", file })) : []),
  ];
  return {
    meeting: {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      platform: MeetingPlatform.Escribe,
      date: meeting.date,
      startTime: meeting.startTime,
      location: meeting.location,
      name: meeting.meetingType,
      agendaUrl: client.resolveUrl(reference.href),
      agendaExtractUrl: agenda === undefined ? null : client.resolveUrl(agenda.href),
      minutesUrl: minutes === undefined ? null : client.resolveUrl(minutes.href),
      videoUrl: meetingRecording(meeting, client),
      platformKeys: [{ keyType: PlatformKeyType.EscribeMeetingId, keyValue: meeting.id }],
      agendaItems: readItems,
      minutesText: null,
      unplacedDocuments:
        read === null
          ? null
          : "page" in read
            ? unplacedDocuments(readItems, read.page.documents)
            : read.printed.unplaced,
      unservedDocuments: [],
      itemsDeferTo: null,
      distinctFrom: [],
      documentAccess: OPEN_DOWNLOAD_ACCESS,
      videoPassword: "",
      scheduled: false,
      scheduledLinks: null,
    },
    typeEvidence: {
      name: meeting.meetingType,
      declared: null,
      cancelled: notice !== undefined,
      printedNotice: read !== null && "printed" in read ? printedMeetingEvidence(read.printed) : null,
      comment: null,
      fileSuffix: null,
      bodyLabel: null,
      bodyName: null,
    },
    listedFiles: {
      kind: "read",
      files: listedFiles,
      omissions: [],
    },
    afterFinalize: null,
  };
}

export const ESCRIBE_ADAPTER: PlatformAdapter<PublishedEScribeMeeting> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseEScribeSourceConfig(sourceConfig);
    const client = createRealEScribeClient(
      config.baseUrl,
      config.jurisdiction,
      ctx.httpClient,
      ctx.wafFiles,
      realSleep,
      policy.attachment,
    );
    const meetings = await client.fetchMeetings(config.escribeMeetingTypes);
    const published: readonly PublishedEScribeMeeting[] = meetings.flatMap((meeting) => {
      const first = meeting.documents.find((d) => d.type !== VIDEO_TYPE);
      return first === undefined ? [] : [{ meeting, first }];
    });
    const dateOf = (entry: PublishedEScribeMeeting): string => entry.meeting.date;
    const memberOf = (entry: PublishedEScribeMeeting): string =>
      knownPlatformKeyMember(PlatformKeyType.EscribeMeetingId, entry.meeting.id);
    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: published,
      observation: summarizeSharedArchiveObservation(
        published,
        meetings.length,
        dateOf,
        (entry) => listedRecording(meetingRecording(entry.meeting, client), memberOf(entry)),
      ),
      dateOf,
      membersOf: (entry) => [memberOf(entry)],
      reread: () => false,
      prepare: async (selection) => ({
        entries: selection.unseen,
        after: null,
        finish: null,
        supplemental: [],
        read: async ({ meeting, first }) =>
          buildMeetingDraft(meeting, first, await readAgenda(meeting, client), config, client),
      }),
    };
  },
};

export const parseEScribeStructural = buildPlatformParser(ESCRIBE_ADAPTER);
