import {
  finalizeParsedMeeting,
  listedRecording,
  MeetingType,
  minutesUrlForSession,
  otherDocumentsItems,
  parsePrimeGovSourceConfig,
  summarizeSharedArchiveObservation,
} from "@councilalerts/civic-sources";
import type { ParsedMeeting, PrimeGovSourceConfig } from "@councilalerts/civic-sources";
import { knownPlatformKeyMember, PlatformKeyType } from "@councilalerts/shared";
import { createRealPrimeGovClient } from "../../../clients/primegov/client.js";
import type { PrimeGovClient } from "../../../clients/primegov/client.js";
import { PRIMEGOV_OUTPUT_HTML } from "../../../clients/primegov/decode.js";
import type { PrimeGovDocument, PrimeGovMeeting } from "../../../clients/primegov/decode.js";
import { buildPrimeGovMinutesByDate } from "../../../clients/primegov/minutes.js";
import {
  addPrimeGovPacketMinutes,
  offersNoPrimeGovOpenSessionMinutes,
} from "../../../clients/primegov/packet-minutes.js";
import { numberByPrintedAgenda } from "../../../clients/primegov/printed-numbers.js";
import { unplacedDocuments } from "../../unplaced-documents.js";
import type { MeetingDraft, PlatformAdapter, PlatformPolicy, PlatformResolution } from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import {
  agendaPdf,
  buildPrimeGovMeetingDraft,
  DUPLICATE_TITLE,
  meetingDate,
  meetingTypeEvidence,
  PACKET_TEMPLATE_NAME,
  pdfsOf,
  projectScheduledPrimeGovMeeting,
  selectScheduleTierPrimeGovMeetings,
  type WalkedMeeting,
} from "./project-meeting.js";

interface PublishedPrimeGovMeeting {
  readonly meeting: PrimeGovMeeting;
  readonly first: PrimeGovDocument;
}

function memberOf(meeting: PrimeGovMeeting): string {
  return knownPlatformKeyMember(PlatformKeyType.PrimeGovMeetingId, String(meeting.id));
}

async function walkWithoutPage(
  client: PrimeGovClient,
  config: PrimeGovSourceConfig,
  meeting: PrimeGovMeeting,
  first: PrimeGovDocument,
  resolveType: PlatformPolicy["meetingType"],
): Promise<WalkedMeeting> {
  const { items, unowned } = await client.fetchSearchItems(
    config.primegovCommitteeId,
    meeting.id,
    meetingDate(meeting),
  );
  const documents = [...items.flatMap((item) => item.attachments), ...unowned];
  const agenda = agendaPdf(meeting);
  if (agenda === null || resolveType(meetingTypeEvidence(meeting)) === MeetingType.Cancelled) {
    return {
      meeting,
      first,
      html: null,
      items: [...items, ...otherDocumentsItems(unowned)],
      unplaced: unplacedDocuments(items, documents),
      documents,
    };
  }
  const packet = pdfsOf(meeting).find((d) => PACKET_TEMPLATE_NAME.test(d.templateName));
  if (items.length > 0 || unowned.length > 0) {
    const minutesApprovals = config.minutesApprovals;
    const packetToRead =
      packet !== undefined &&
      minutesApprovals !== null &&
      offersNoPrimeGovOpenSessionMinutes(items, minutesApprovals)
        ? { packet, minutesApprovals }
        : null;
    const printed = await client.fetchAgendaPdf(
      agenda.templateId,
      packetToRead === null ? null : packetToRead.packet.templateId,
    );
    const numbered = numberByPrintedAgenda(items, printed.items);
    const placed =
      packetToRead === null
        ? numbered
        : addPrimeGovPacketMinutes(numbered, printed.items, packetToRead.minutesApprovals);
    return {
      meeting,
      first,
      html: null,
      items: [...placed, ...otherDocumentsItems(unowned)],
      unplaced: unplacedDocuments(placed, documents),
      documents,
    };
  }
  if (packet === undefined) {
    const printed = await client.fetchAgendaPdf(agenda.templateId, null);
    return { meeting, first, html: null, items: printed.items, unplaced: printed.unplaced ?? [], documents: [] };
  }
  const printed = await client.fetchAgendaPdf(agenda.templateId, packet.templateId);
  return { meeting, first, html: null, items: printed.items, unplaced: printed.unplaced, documents: [] };
}

export const PRIMEGOV_ADAPTER: PlatformAdapter<PublishedPrimeGovMeeting> = {
  async open(sourceConfig, ctx, policy) {
    const config = parsePrimeGovSourceConfig(sourceConfig);
    const client = createRealPrimeGovClient(
      config.baseUrl,
      config.jurisdiction,
      ctx.httpClient,
      policy.attachment,
    );
    const floor = ctx.archiveFloorDate;
    const fetchOptions =
      floor === null
        ? undefined
        : { minArchiveYear: Number.parseInt(floor.slice(0, 4), 10) };
    const meetings = await client.fetchMeetings(config.primegovCommitteeId, fetchOptions);
    const isScheduleTier = ctx.ingestionTier === "schedule";

    const listed = meetings.filter((meeting) => !DUPLICATE_TITLE.test(meeting.title));
    const published: readonly PublishedPrimeGovMeeting[] = listed.flatMap((meeting) => {
      const [first] = meeting.documents;
      return first === undefined ? [] : [{ meeting, first }];
    });

    if (isScheduleTier && listed.length > 0) {
      ctx.reportObservedListingKeys(new Set(listed.map(memberOf)));
    }

    const observedMeetings = isScheduleTier ? listed : published.map((entry) => entry.meeting);
    const allDates = new Set(meetings.map(meetingDate));
    const minutesApprovals = config.minutesApprovals;

    const readMeeting = async ({ meeting, first }: PublishedPrimeGovMeeting): Promise<MeetingDraft> => {
      const html = meeting.documents.find((d) => d.compileOutputType === PRIMEGOV_OUTPUT_HTML) ?? null;
      const read =
        html === null
          ? null
          : await client.fetchAgendaPage(
            html.templateId,
            minutesApprovals === null ? [] : minutesApprovals.minutesOtherBodyNames,
            {
              committeeId: config.primegovCommitteeId,
              date: meetingDate(meeting),
            },
          );
      const walked: WalkedMeeting =
        read?.kind === "page"
          ? {
            meeting,
            first,
            html,
            items: read.page.items,
            unplaced: unplacedDocuments(read.page.items, read.page.documents),
            documents: read.page.documents,
          }
          : await walkWithoutPage(client, config, meeting, first, policy.meetingType);
      return buildPrimeGovMeetingDraft(walked, config, client);
    };

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: isScheduleTier ? [] : published,
      observation: summarizeSharedArchiveObservation(
        observedMeetings,
        meetings.length,
        meetingDate,
        (meeting) => listedRecording(meeting.videoUrl, memberOf(meeting)),
      ),
      dateOf: (entry) => meetingDate(entry.meeting),
      membersOf: (entry) => [memberOf(entry.meeting)],
      reread: () => false,
      prepare: async (selection): Promise<PlatformResolution<PublishedPrimeGovMeeting>> => {
        if (isScheduleTier) {
          const supplemental = selectScheduleTierPrimeGovMeetings(
            listed,
            ctx.scheduledHorizon,
            policy.meetingType,
          ).map((meeting) =>
            projectScheduledPrimeGovMeeting(meeting, config, client, policy.meetingType),
          );
          return {
            entries: [],
            read: readMeeting,
            after: null,
            supplemental,
            finish: null,
          };
        }
        return {
          entries: selection.unseen,
          read: readMeeting,
          after: null,
          supplemental: [],
          finish:
            minutesApprovals === null
              ? null
              : async (all): Promise<readonly ParsedMeeting[]> => {
                const minutesByDate = buildPrimeGovMinutesByDate(
                  [...all].reverse().flatMap((m) => m.agendaItems),
                  allDates,
                  minutesApprovals,
                );
                return all.map((m) => {
                  if (m.minutesUrl !== null) {
                    return m;
                  }
                  const joined = minutesUrlForSession(minutesByDate, m.date, m.meetingType);
                  return joined === null ? m : finalizeParsedMeeting({ ...m, minutesUrl: joined });
                });
              },
        };
      },
    };
  },
};

export const parsePrimeGovStructural = buildPlatformParser(PRIMEGOV_ADAPTER);
