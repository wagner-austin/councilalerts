import {
  listedRecording,
  OPEN_DOWNLOAD_ACCESS,
  parseWordpressYearPagesSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { NO_PRINTED_AGENDA, printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import { YearPageDocumentRole } from "../../../clients/wordpress-year-pages/year-page.js";
import { createRealWordpressYearPagesClient } from "../../../clients/wordpress-year-pages/client.js";
import { readYearPageArchive } from "../../../clients/wordpress-year-pages/archive.js";
import type { YearPageDocument, YearPageMeeting } from "../../../clients/wordpress-year-pages/year-page.js";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
  requireIndex,
} from "@councilalerts/shared";
import type { MeetingDraft, PlatformAdapter, RawPlatformFile } from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

const log = createStructuredLogger("watcher");

function first(meeting: YearPageMeeting, role: YearPageDocumentRole): YearPageDocument | undefined {
  return meeting.documents.find((d) => d.role === role);
}

function meetingRecording(meeting: YearPageMeeting): string | null {
  const recording = first(meeting, YearPageDocumentRole.Recording);
  return recording === undefined ? null : recording.url;
}

function agendaFileOf(meeting: YearPageMeeting): YearPageDocument | undefined {
  const agenda = first(meeting, YearPageDocumentRole.Agenda);
  return agenda === undefined ? first(meeting, YearPageDocumentRole.Packet) : agenda;
}

function readFileOf(meeting: YearPageMeeting): YearPageDocument | undefined {
  const packet = first(meeting, YearPageDocumentRole.Packet);
  return packet === undefined ? first(meeting, YearPageDocumentRole.Agenda) : packet;
}

function meetingDate(meeting: YearPageMeeting): string {
  return meeting.date;
}

function memberOf(meeting: YearPageMeeting): string {
  return knownPlatformKeyMember(PlatformKeyType.WordpressYearPageMeeting, meeting.key);
}

function rawListedFile(document: YearPageDocument): RawPlatformFile {
  return {
    url: document.url,
    classificationUrl: new URL(document.url).pathname,
    title: document.title,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
}

export const WORDPRESS_YEAR_PAGES_ADAPTER: PlatformAdapter<YearPageMeeting> = {
  async open(sourceConfig, ctx) {
    const config = parseWordpressYearPagesSourceConfig(sourceConfig);
    const client = createRealWordpressYearPagesClient(config.baseUrl, config.jurisdiction, ctx.httpClient);
    const archive = readYearPageArchive(await client.fetchAllPages(), config.yearPageTitle, config.fileRootMoves);
    for (const link of archive.passedOver) {
      log(
        "warn",
        `wordpress-year-pages[${config.jurisdiction}]: passed over "${link.text}", which links ${link.href}, no document, recording or child page`,
      );
    }
    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: archive.meetings,
      observation: summarizeSourceObservation(archive.meetings, meetingDate, (m) =>
        listedRecording(meetingRecording(m), memberOf(m)),
      ),
      dateOf: meetingDate,
      membersOf: (meeting) => [memberOf(meeting)],
      reread: () => false,
      prepare: async (selection) => ({
        entries: selection.unseen,
        after: null,
        finish: null,
        supplemental: [],
        read: async (meeting): Promise<MeetingDraft> => {
          const read = readFileOf(meeting);
          const printed = read === undefined ? NO_PRINTED_AGENDA : await client.readAgenda(read.url);
          const agenda = first(meeting, YearPageDocumentRole.Agenda);
          const packet = first(meeting, YearPageDocumentRole.Packet);
          const minutes = first(meeting, YearPageDocumentRole.Minutes);
          const recording = first(meeting, YearPageDocumentRole.Recording);
          const primary = agendaFileOf(meeting);
          const extract = readFileOf(meeting);
          const placed = [agenda, packet, minutes, recording];
          const further = meeting.documents.filter((d) => !placed.includes(d));
          const listedDocuments = [
            ...(extract === undefined ? [] : [extract]),
            ...(minutes === undefined ? [] : [minutes]),
            ...further,
          ];
          const name = requireIndex(meeting.names, 0, `meeting ${meeting.key}'s headings`);
          return {
            meeting: {
              jurisdiction: config.jurisdiction,
              bodySlug: config.bodySlug,
              platform: MeetingPlatform.WordpressYearPages,
              date: meeting.date,
              startTime: null,
              location: null,
              name,
              agendaUrl: primary === undefined ? meeting.pageUrl : primary.url,
              agendaExtractUrl: extract === undefined ? null : extract.url,
              minutesUrl: minutes === undefined ? null : minutes.url,
              videoUrl: meetingRecording(meeting),
              platformKeys: [{ keyType: PlatformKeyType.WordpressYearPageMeeting, keyValue: meeting.key }],
              agendaItems: printed.items,
              minutesText: null,
              unplacedDocuments: printed.unplaced,
              unservedDocuments: [],
              itemsDeferTo: null,
              distinctFrom: [],
              documentAccess: OPEN_DOWNLOAD_ACCESS,
              videoPassword: "",
              scheduled: false,
              scheduledLinks: null,
            },
            typeEvidence: {
              name,
              declared: null,
              cancelled: false,
              printedNotice: printedMeetingEvidence(printed),
              comment: null,
              fileSuffix: null,
              bodyLabel: null,
              bodyName: null,
            },
            listedFiles: {
              kind: "read",
              files: listedDocuments.map((document) => ({ kind: "raw", file: rawListedFile(document) })),
              omissions: [],
            },
            afterFinalize: null,
          };
        },
      }),
    };
  },
};

export const parseWordpressYearPagesStructural = buildPlatformParser(WORDPRESS_YEAR_PAGES_ADAPTER);
