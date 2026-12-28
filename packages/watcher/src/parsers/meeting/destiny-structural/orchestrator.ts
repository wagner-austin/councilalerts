import {
  AGENDA_PACKET_ITEM_TITLE,
  buildMinutesFilesByDate,
  decodeMinutesApprovalSource,
  finalizeParsedMeeting,
  freshAttachment,
  listedRecording,
  minutesApprovalDeclarations,
  minutesApprovalsOfParsedItems,
  minutesUrlForSession,
  NO_MINUTES_APPROVAL_DECLARATIONS,
  OPEN_DOWNLOAD_ACCESS,
  parseDestinySourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { classifyDestinyPrintForm } from "../../../clients/destiny/memo.js";
import { createRealDestinyClient } from "../../../clients/destiny/client.js";
import { DestinyAgendaKind } from "../../../clients/destiny/listing.js";
import type {
  MeetingType,
  ParsedAgendaItem,
  ParsedAttachment,
  ParsedMeeting,
} from "@councilalerts/civic-sources";
import type { DestinyAgendaEntry } from "../../../clients/destiny/agenda.js";
import type { DestinyClient } from "../../../clients/destiny/client.js";
import type { DestinyMeeting } from "../../../clients/destiny/listing.js";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
  requireIndex,
} from "@councilalerts/shared";
import type {
  ListedPlatformFile,
  MeetingDraft,
  MeetingTypeEvidence,
  PlatformAdapter,
  PlatformFollowup,
  PlatformPolicy,
  PlatformResolution,
  RawPlatformFile,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

const log = createStructuredLogger("watcher");

const STAFF_REPORT_TITLE = "Staff Report";

interface WalkedMeeting {
  readonly meeting: DestinyMeeting;
  readonly notice: MeetingType | null;
  readonly sitting: MeetingType | null;
  readonly items: readonly ParsedAgendaItem[];
  readonly packetHref: string | null;
  readonly unplaced: readonly string[] | null;
}

async function attachmentsOf(
  entry: DestinyAgendaEntry,
  client: DestinyClient,
  policy: PlatformPolicy,
): Promise<readonly ParsedAttachment[]> {
  if (entry.memoHref === null) {
    return [];
  }
  const memo = await client.fetchMemo(entry.memoHref);
  const printForm = client.resolveUrl(memo.printHref);
  const report = freshAttachment({
    url: printForm,
    title: STAFF_REPORT_TITLE,
    attachmentType: classifyDestinyPrintForm(printForm),
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
  const files = memo.files.map((file): ParsedAttachment => {
    const url = client.resolveUrl(file.href);
    return policy.attachment({
      url,
      classificationUrl: url,
      title: file.title,
      pages: null,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    });
  });
  return [report, ...files];
}

async function readAgenda(
  meeting: DestinyMeeting,
  client: DestinyClient,
  policy: PlatformPolicy,
): Promise<WalkedMeeting> {
  if (meeting.agenda.kind === DestinyAgendaKind.Packet) {
    return { meeting, notice: null, sitting: null, items: [], packetHref: meeting.agenda.href, unplaced: null };
  }
  const agenda = await client.fetchAgenda(meeting.agenda.href);
  const carried = new Set(agenda.entries.map((entry) => entry.memoHref));
  const unplaced = agenda.memoLinks.filter((link) => !carried.has(link.href)).map((link) => link.title);
  const items: ParsedAgendaItem[] = [];
  for (const entry of agenda.entries) {
    items.push({
      number: entry.number,
      title: entry.title,
      section: entry.section,
      action: null,
      description: entry.description,
      attachments: await attachmentsOf(entry, client, policy),
    });
  }
  return { meeting, notice: agenda.notice, sitting: agenda.sitting, items, packetHref: agenda.packetHref, unplaced };
}

function typeEvidenceOf(
  meeting: DestinyMeeting,
  notice: MeetingType | null,
  sitting: MeetingType | null,
): MeetingTypeEvidence {
  return {
    name: meeting.name,
    declared: null,
    cancelled: false,
    printedNotice: notice === null && sitting === null ? null : { notice, sitting },
    comment: null,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: null,
  };
}

function meetingDate(meeting: DestinyMeeting): string {
  return meeting.date;
}

function memberOf(meeting: DestinyMeeting): string {
  return knownPlatformKeyMember(PlatformKeyType.DestinyAgendaSeq, meeting.seq);
}

function rawListedPacket(url: string): ListedPlatformFile {
  const file: RawPlatformFile = {
    url,
    classificationUrl: url,
    title: AGENDA_PACKET_ITEM_TITLE,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  return { kind: "raw", file };
}

const CANDIDATE_FORUM = /\bcandidates?'?\s+forum\b/i;

export function isCandidateForum(meeting: DestinyMeeting): boolean {
  return CANDIDATE_FORUM.test(meeting.name);
}

export const DESTINY_ADAPTER: PlatformAdapter<DestinyMeeting> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseDestinySourceConfig(sourceConfig);
    const approvals = decodeMinutesApprovalSource(sourceConfig, "minutesApprovalLoneReport");
    const declarations = approvals === null ? NO_MINUTES_APPROVAL_DECLARATIONS : minutesApprovalDeclarations(approvals);
    const client = createRealDestinyClient(config.baseUrl, config.destinyAgencyId, config.jurisdiction, ctx.httpClient);
    const meetings = (await client.fetchMeetings(config.destinyMeetingType)).filter((m) => !isCandidateForum(m));

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: meetings,
      observation: summarizeSourceObservation(meetings, meetingDate, (meeting) =>
        listedRecording(meeting.videoHref, memberOf(meeting)),
      ),
      dateOf: meetingDate,
      membersOf: (meeting) => [memberOf(meeting)],
      reread: () => false,
      prepare: async ({ known: knownKeys, sinceFloor, unseen }): Promise<PlatformResolution<DestinyMeeting>> => {
        const noticeBySeq = new Map<string, MeetingType>();
        let minutesByDate: ReturnType<typeof buildMinutesFilesByDate> | null = null;

        const read = async (meeting: DestinyMeeting): Promise<MeetingDraft> => {
          const walked = await readAgenda(meeting, client, policy);
          if (walked.notice !== null) {
            noticeBySeq.set(meeting.seq, walked.notice);
          }
          const packetUrl = walked.packetHref === null ? null : client.resolveUrl(walked.packetHref);
          const listedFiles: ListedPlatformFile[] = [
            ...(packetUrl === null ? [] : [rawListedPacket(packetUrl)]),
            ...walked.items.flatMap((item): readonly ListedPlatformFile[] =>
              item.attachments.map((file) => ({ kind: "parsed", file })),
            ),
          ];
          return {
            meeting: {
              jurisdiction: config.jurisdiction,
              bodySlug: config.bodySlug,
              platform: MeetingPlatform.Destiny,
              date: meeting.date,
              startTime: null,
              location: null,
              name: meeting.name,
              agendaUrl: client.resolveUrl(meeting.agenda.href),
              agendaExtractUrl: packetUrl,
              minutesUrl: null,
              videoUrl: meeting.videoHref,
              platformKeys: [{ keyType: PlatformKeyType.DestinyAgendaSeq, keyValue: meeting.seq }],
              agendaItems: walked.items,
              minutesText: null,
              unplacedDocuments: walked.unplaced,
              unservedDocuments: [],
              itemsDeferTo: null,
              distinctFrom: [],
              documentAccess: OPEN_DOWNLOAD_ACCESS,
              videoPassword: "",
              scheduled: false,
              scheduledLinks: null,
            },
            typeEvidence: typeEvidenceOf(meeting, walked.notice, walked.sitting),
            listedFiles: { kind: "read", files: listedFiles, omissions: [] },
            afterFinalize: null,
          };
        };

        return {
          entries: unseen,
          read,
          supplemental: [],
          after: async (resolved): Promise<PlatformFollowup<DestinyMeeting>> => {
            const joined = buildMinutesFilesByDate(
              minutesApprovalsOfParsedItems(
                [...resolved].reverse().flatMap((m) => m.agendaItems),
                declarations,
              ),
              new Set(meetings.map(meetingDate)),
              null,
            );
            minutesByDate = joined;
            const settledJoined = sinceFloor.filter(
              (m) =>
                knownKeys.has(memberOf(m)) &&
                minutesUrlForSession(joined, m.date, policy.meetingType(typeEvidenceOf(m, null, null))) !== null,
            );
            if (settledJoined.length === 0) {
              return { entries: [], read };
            }
            const awaiting = await ctx.getPlatformKeysAwaitingMinutes(config.jurisdiction, config.bodySlug);
            const due = settledJoined.filter((m) => awaiting.has(memberOf(m)));
            log(
              "info",
              `destiny[${config.jurisdiction}]: ${String(due.length)} of ${String(settledJoined.length)} settled meetings whose minutes ` +
                `${String(resolved.length)} walked meetings approved still await them; re-reading each`,
            );
            return { entries: due, read };
          },
          finish: async (all): Promise<readonly ParsedMeeting[]> => {
            if (minutesByDate === null) {
              throw new Error("DESTINY_APPROVAL_JOIN_UNREAD");
            }
            const joined = minutesByDate;
            const finished: ParsedMeeting[] = [];
            for (const meeting of all) {
              const seq = requireIndex(meeting.platformKeys, 0, "destiny meeting platformKeys").keyValue;
              const notice = noticeBySeq.get(seq);
              let items = meeting.agendaItems;
              if (notice !== undefined) {
                const noticeMinutes = minutesUrlForSession(joined, meeting.date, notice);
                if (noticeMinutes !== null) {
                  items = (await client.readMinutes(noticeMinutes)).items;
                }
              }
              const minutesUrl = minutesUrlForSession(joined, meeting.date, meeting.meetingType);
              finished.push(
                minutesUrl === null && items === meeting.agendaItems
                  ? meeting
                  : finalizeParsedMeeting({ ...meeting, agendaItems: items, minutesUrl }),
              );
            }
            return finished;
          },
        };
      },
    };
  },
};

export const parseDestinyStructural = buildPlatformParser(DESTINY_ADAPTER);
