import {
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
  parseRevizeSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { MeetingPlatform, knownPlatformKeyMember, PlatformKeyType } from "@councilalerts/shared";
import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import { createRealRevizeClient, resolveRevizeUrl } from "../../../clients/revize/client.js";
import type { RevizeDetail } from "../../../clients/revize/detail.js";
import type { RevizeMeeting } from "../../../clients/revize/listing.js";
import type { MeetingDraft, MeetingTypeEvidence, PlatformAdapter, RawPlatformFile } from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import { walkMeetingPages } from "../recording-walk.js";

function recordingOf(detail: RevizeDetail | null): string | null {
  const [first] = detail === null ? [] : detail.recordingHrefs;
  return first ?? null;
}

function memberOf(meeting: RevizeMeeting): string {
  return knownPlatformKeyMember(PlatformKeyType.RevizeRecordId, meeting.recordId);
}

function typeEvidence(meeting: RevizeMeeting): MeetingTypeEvidence {
  return {
    name: meeting.name,
    declared: null,
    cancelled: false,
    printedNotice: null,
    comment: null,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: null,
  };
}

export const REVIZE_ADAPTER: PlatformAdapter<RevizeMeeting> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseRevizeSourceConfig(sourceConfig);
    const client = createRealRevizeClient(config.revizeListingUrl, config.jurisdiction, ctx.httpClient);
    const listing = await client.fetchListing();
    const dateOf = (meeting: RevizeMeeting): string => meeting.date;
    const detailOf = (meeting: RevizeMeeting): Promise<RevizeDetail | null> =>
      meeting.detailHref === null ? Promise.resolve(null) : client.fetchDetail(listing.base, meeting.detailHref);
    const walk = await walkMeetingPages(ctx, config.jurisdiction, config.bodySlug, listing.meetings, {
      dateOf,
      memberOf,
      readPage: detailOf,
      recordingOf,
    });
    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: listing.meetings,
      observation: summarizeSourceObservation(listing.meetings, dateOf, walk.recordingOf),
      dateOf,
      membersOf: (meeting) => [memberOf(meeting)],
      reread: walk.rereads,
      prepare: async (selection) => ({
        entries: selection.unseen,
        after: null,
        finish: null,
        supplemental: [],
        read: async (meeting): Promise<MeetingDraft> => {
          const walked = walk.pageOf(meeting);
          const detail = walked === undefined ? await detailOf(meeting) : walked;
          const agendaUrl = resolveRevizeUrl(listing.base, meeting.agendaHref);
          const minutesUrl = meeting.minutesHref === null ? null : resolveRevizeUrl(listing.base, meeting.minutesHref);
          const printed = await client.readAgenda(agendaUrl);

          const recorded = printed.items.length === 0 && printed.notice === null &&
            policy.meetingType(typeEvidence(meeting)) !== MeetingType.Cancelled && minutesUrl !== null
            ? await client.readAgenda(minutesUrl)
            : printed;
          const listedFiles = [
            { href: meeting.agendaHref, title: "Agenda" },
            ...(meeting.minutesHref === null ? [] : [{ href: meeting.minutesHref, title: "Minutes" }]),
            ...(detail === null ? [] : detail.files),
          ].map((file): RawPlatformFile => {
            const url = resolveRevizeUrl(listing.base, file.href);
            return {
              url,

              classificationUrl: new URL(url).pathname,
              title: file.title,
              pages: null,
              downloadAccess: OPEN_DOWNLOAD_ACCESS,
            };
          });
          return {
            meeting: {
              jurisdiction: config.jurisdiction,
              bodySlug: config.bodySlug,
              platform: MeetingPlatform.Revize,
              date: meeting.date,
              startTime: null,
              location: null,
              name: meeting.name,
              agendaUrl,
              agendaExtractUrl: agendaUrl,
              minutesUrl,
              videoUrl: recordingOf(detail),
              platformKeys: [{ keyType: PlatformKeyType.RevizeRecordId, keyValue: meeting.recordId }],
              agendaItems: recorded.items,
              minutesText: null,
              unplacedDocuments: recorded.unplaced,
              unservedDocuments: [],
              itemsDeferTo: null,
              distinctFrom: [],
              documentAccess: OPEN_DOWNLOAD_ACCESS,
              videoPassword: "",
              scheduled: false,
              scheduledLinks: null,
            },
            typeEvidence: { ...typeEvidence(meeting), printedNotice: printedMeetingEvidence(printed) },
            listedFiles: {
              kind: "read",
              files: listedFiles.map((file) => ({ kind: "raw", file })),
              omissions: [],
            },
            afterFinalize: null,
          };
        },
      }),
    };
  },
};

export const parseRevizeStructural = buildPlatformParser(REVIZE_ADAPTER);
