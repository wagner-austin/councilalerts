import {
  buildGranicusHost,
  listedRecording,
  OPEN_DOWNLOAD_ACCESS,
  parseGovAccessArchiveSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
} from "@councilalerts/shared";
import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import { listedRecordingUnheld } from "../../structural-meeting-parser-helpers.js";
import { createRealGovAccessArchiveClient } from "../../../clients/govaccess-archive/client.js";
import type { GovAccessAgendaReading } from "../../../clients/govaccess-archive/client.js";
import {
  govAccessMeetingCancelled,
  withViewRecordings,
} from "../../../clients/govaccess-archive/view-recordings.js";
import { GovAccessDocumentRole } from "../../../clients/govaccess-archive/year-table.js";
import type { GovAccessArchiveMeeting } from "../../../clients/govaccess-archive/year-table.js";
import { createRealGranicusClient } from "../../../clients/granicus/client.js";
import type { MeetingDraft, PlatformAdapter, PlatformResolution, RawPlatformFile } from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

const log = createStructuredLogger("watcher");

function nameOf(meeting: GovAccessArchiveMeeting, reading: GovAccessAgendaReading): string {
  if (meeting.session !== null) {
    return meeting.session;
  }
  if (reading.heading !== null) {
    return reading.heading;
  }
  throw new Error(
    `GOVACCESS_MEETING_UNNAMED: ${meeting.date} (document ${String(meeting.key.documentId)}) names no session ` +
      "in its type cell or its agenda's title",
  );
}

function memberOf(meeting: GovAccessArchiveMeeting): string {
  return knownPlatformKeyMember(PlatformKeyType.GovaccessDocumentId, String(meeting.key.documentId));
}

export const GOVACCESS_ARCHIVE_ADAPTER: PlatformAdapter<GovAccessArchiveMeeting> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseGovAccessArchiveSourceConfig(sourceConfig);
    const client = createRealGovAccessArchiveClient(config.baseUrl, config.jurisdiction, ctx.httpClient);
    const rows: GovAccessArchiveMeeting[] = [];
    for (const path of config.yearPagePaths) {
      const table = await client.fetchYearPage(path);
      for (const link of table.passedOver) {
        log("warn", `govaccess-archive[${config.jurisdiction}]: passed over "${link.text}" on ${path}, which links ${link.href}, no document or clip`);
      }
      rows.push(...table.meetings);
    }
    const view = createRealGranicusClient(
      buildGranicusHost(config.granicusSubdomain),
      config.jurisdiction,
      config.granicusSubdomain,
      config.viewId,
      ctx.httpClient,
      policy.meetingType,
    );
    const recorded = withViewRecordings(rows, await view.fetchMeetings(), config.titlePattern, policy.meetingType);
    for (const row of recorded.ambiguous) {
      log(
        "warn",
        `govaccess-archive[${config.jurisdiction}]: ${row.date} "${row.session}" links no recording and view ` +
          `${String(config.viewId)} lists ${String(row.recordings.length)} that fit it (${row.recordings.join(", ")}), so it takes none`,
      );
    }
    const meetings = recorded.meetings;
    const held = await ctx.getHeldRecordingUrls(config.jurisdiction, config.bodySlug);
    const dateOf = (meeting: GovAccessArchiveMeeting): string => meeting.date;
    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: meetings,
      observation: summarizeSourceObservation(meetings, dateOf, (meeting) =>
        listedRecording(meeting.recordingUrl, memberOf(meeting)),
      ),
      dateOf,
      membersOf: (meeting) => [memberOf(meeting)],
      reread: (meeting) => listedRecordingUnheld(held, memberOf(meeting), meeting.recordingUrl),
      prepare: async (selection): Promise<PlatformResolution<GovAccessArchiveMeeting>> => {
        log(
          "info",
          `[govaccess-archive] ${config.jurisdiction}/${config.bodySlug}: ${String(meetings.length)} meetings listed, ` +
            `${String(selection.unseen.length)} emitted`,
        );
        return {
          entries: selection.unseen,
          after: null,
          finish: null,
          supplemental: [],
          read: async (meeting): Promise<MeetingDraft> => {
            const reading = await client.readAgenda(meeting.key.url);
            const { key } = meeting;
            const minutes = meeting.documents.find((d) => d.role === GovAccessDocumentRole.Minutes);
            const name = nameOf(meeting, reading);
            const listedFiles = meeting.documents.map((d): RawPlatformFile => ({
              url: d.url,
              classificationUrl: new URL(d.url).pathname,
              title: d.title,
              pages: null,
              downloadAccess: OPEN_DOWNLOAD_ACCESS,
            }));
            return {
              meeting: {
                jurisdiction: config.jurisdiction,
                bodySlug: config.bodySlug,
                platform: MeetingPlatform.Granicus,
                date: meeting.date,
                startTime: null,
                location: null,
                name,
                agendaUrl: key.url,
                agendaExtractUrl: key.url,
                minutesUrl: minutes === undefined ? null : minutes.url,
                videoUrl: meeting.recordingUrl,
                platformKeys: [{ keyType: PlatformKeyType.GovaccessDocumentId, keyValue: String(key.documentId) }],
                agendaItems: reading.printed.items,
                minutesText: null,
                unplacedDocuments: reading.printed.unplaced,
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
                cancelled: govAccessMeetingCancelled(meeting),
                printedNotice: printedMeetingEvidence(reading.printed),
                comment: null,
                fileSuffix: null,
                bodyLabel: null,
                bodyName: null,
              },
              listedFiles: {
                kind: "read",
                files: listedFiles.map((file) => ({ kind: "raw", file })),
                omissions: [],
              },
              afterFinalize: null,
            };
          },
        };
      },
    };
  },
};

export const parseGovAccessArchiveStructural = buildPlatformParser(GOVACCESS_ARCHIVE_ADAPTER);
