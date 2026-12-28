import { buildMeetingDetailUrl } from "../../../clients/provox/urls.js";
import {
  buildMinutesFilesByDate,
  finalizeParsedMeeting,
  MeetingType,
  minutesApprovalsOfParsedItems,
  minutesUrlForSession,
  NO_MINUTES_APPROVAL_DECLARATIONS,
  OPEN_DOWNLOAD_ACCESS,
  parseProvoxStructuralSourceConfig,
  summarizeSharedArchiveObservation,
} from "@councilalerts/civic-sources";
import { createRealProvoxClient } from "../../../clients/provox/client.js";
import type { ParsedMeeting, PrintedMeetingEvidence } from "@councilalerts/civic-sources";
import type { ProvoxClient } from "../../../clients/provox/types.js";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
} from "@councilalerts/shared";
import type { MeetingDetailFields } from "../../../clients/provox/meeting-detail-parser.js";
import type { MeetingListEntry } from "../../../clients/provox/meeting-list-walker.js";

import { walkMeetingPages } from "../recording-walk.js";
import {
  PlatformOmissionReason,
  type ListedPlatformFile,
  type MeetingDraft,
  type MeetingTypeEvidence,
  type PlatformAdapter,
  type PlatformFollowup,
  type PlatformOmission,
  type PlatformPolicy,
  type PlatformResolution,
  type RawPlatformFile,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import { itemsOf } from "./items.js";
import type { ReadItems } from "./page-list.js";

const PROVOX_USER_AGENT: string =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";

const log = createStructuredLogger("watcher");

interface WalkedMeeting extends ReadItems {
  readonly entry: MeetingListEntry;
  readonly detail: MeetingDetailFields;
  readonly date: string;
}

function typeEvidenceOf(
  name: string,
  cancelled: boolean,
  comment: string | null,
  printedNotice: PrintedMeetingEvidence | null,
): MeetingTypeEvidence {
  return {
    name,
    declared: null,
    cancelled,
    printedNotice,
    comment,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: null,
  };
}

function meetingDateOf(listed: string, printed: string | null): string {
  return printed !== null && printed !== listed && printed.slice(4) === listed.slice(4) ? printed : listed;
}

function memberOf(entry: MeetingListEntry): string {
  return knownPlatformKeyMember(PlatformKeyType.ProvoxMeetingId, entry.meetingId);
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

function isBareMediaOnlyPage(detail: MeetingDetailFields): boolean {
  const published =
    [detail.agendaUrl, detail.minutesUrl].filter((url) => url !== null).length +
    detail.meetingFiles.length +
    detail.agendaItems.length;
  return !detail.cancelled && published === 0 && detail.mediaUrl !== null;
}

function isRelistingOfSibling(
  detail: MeetingDetailFields,
  sameDateSiblings: readonly MeetingDetailFields[],
  resolveType: PlatformPolicy["meetingType"],
): boolean {
  if (!isBareMediaOnlyPage(detail)) {
    return false;
  }
  return sameDateSiblings.some(
    (page) =>
      page.agendaUrl !== null &&
      page.mediaUrl === detail.mediaUrl &&
      resolveType(typeEvidenceOf(page.name, page.cancelled, page.comment, null)) !== MeetingType.ClosedSession,
  );
}

async function relistsListedMeeting(
  walked: WalkedMeeting,
  listed: readonly MeetingListEntry[],
  fetchDetail: (meetingId: string) => Promise<MeetingDetailFields>,
  resolveType: PlatformPolicy["meetingType"],
): Promise<boolean> {
  const { detail, entry } = walked;
  if (!isBareMediaOnlyPage(detail)) {
    return false;
  }
  const siblings = await Promise.all(
    listed
      .filter((e) => e.date === entry.date && e.meetingId !== entry.meetingId)
      .map((e) => fetchDetail(e.meetingId)),
  );
  return isRelistingOfSibling(detail, siblings, resolveType);
}

function effectiveRecording(
  jurisdiction: string,
  date: string,
  detail: MeetingDetailFields,
  sameDateSiblings: readonly MeetingDetailFields[],
  warnedAmbiguous: Set<string>,
  resolveType: PlatformPolicy["meetingType"],
): string | null {
  const mediaUrl = detail.mediaUrl;
  if (mediaUrl === null) {
    return null;
  }
  const allPages = [detail, ...sameDateSiblings];
  const sharingSiblings = sameDateSiblings.filter(
    (sibling) =>
      sibling.mediaUrl === mediaUrl &&
      !isRelistingOfSibling(
        sibling,
        allPages.filter((page) => page !== sibling),
        resolveType,
      ),
  );
  if (sharingSiblings.length === 0) {
    return mediaUrl;
  }
  const group = [detail, ...sharingSiblings];
  const typeOf = (page: MeetingDetailFields): MeetingType =>
    resolveType(typeEvidenceOf(page.name, page.cancelled, page.comment, null));
  const openClaimants = group.filter((page) => {
    const t = typeOf(page);
    return t !== MeetingType.ClosedSession && t !== MeetingType.Cancelled;
  });
  if (openClaimants.length === 1) {
    return openClaimants[0] === detail ? mediaUrl : null;
  }
  if (openClaimants.length === 0) {
    const liveClaimants = group.filter((page) => typeOf(page) !== MeetingType.Cancelled);
    if (liveClaimants.length === 1) {
      return liveClaimants[0] === detail ? mediaUrl : null;
    }
  }
  const warnKey = `${date}\n${mediaUrl}`;
  if (!warnedAmbiguous.has(warnKey)) {
    warnedAmbiguous.add(warnKey);
    log(
      "warn",
      `provox[${jurisdiction}]: date ${date} has ${String(group.length)} same-day meetings sharing ${mediaUrl} ` +
        "without a single non-closed owner; assigning the recording to neither",
    );
  }
  return null;
}

async function readMeeting(
  jurisdiction: string,
  entry: MeetingListEntry,
  client: ProvoxClient,
  fetchDetail: (meetingId: string) => Promise<MeetingDetailFields>,
  policy: PlatformPolicy,
): Promise<WalkedMeeting> {
  const detail = await fetchDetail(entry.meetingId);
  if (detail.unlinkedMeetingFiles.length > 0) {
    log(
      "warn",
      `provox[${jurisdiction}]: meeting ${entry.meetingId} (${entry.date}) lists ` +
        `${String(detail.unlinkedMeetingFiles.length)} meeting-level attachment row(s) that link no file: ` +
        detail.unlinkedMeetingFiles.map((name) => `"${name}"`).join(", "),
    );
  }
  const read = await itemsOf(jurisdiction, entry, detail, client, policy);
  const date = meetingDateOf(entry.date, read.printedDate);
  if (date !== entry.date) {
    log(
      "warn",
      `provox[${jurisdiction}]: meeting ${entry.meetingId} is listed on ${entry.date} and its agenda file is headed ${date}; ` +
        "dating it by the agenda",
    );
  }
  return { entry, detail, date, ...read };
}

export const PROVOX_ADAPTER: PlatformAdapter<MeetingListEntry> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseProvoxStructuralSourceConfig(sourceConfig);
    const client = createRealProvoxClient(config.agendasuiteCity, PROVOX_USER_AGENT, ctx.httpClient);

    const seenMeetingIds = new Set<string>();
    const recentEntries = await client.fetchMeetingList();
    const aggregatedEntries = [...recentEntries];
    for (const entry of recentEntries) {
      seenMeetingIds.add(entry.meetingId);
    }
    for (const year of config.years) {
      for (const entry of await client.fetchMeetingYear(year)) {
        if (seenMeetingIds.has(entry.meetingId)) continue;
        seenMeetingIds.add(entry.meetingId);
        aggregatedEntries.push(entry);
      }
    }
    const body = config.body.toLowerCase();
    const bodyEntries = aggregatedEntries.filter((e) => e.organizationName.toLowerCase().includes(body));

    const detailCache = new Map<string, MeetingDetailFields>();
    const fetchDetail = async (meetingId: string): Promise<MeetingDetailFields> => {
      const cached = detailCache.get(meetingId);
      if (cached !== undefined) {
        return cached;
      }
      const detail = await client.fetchMeetingDetail(meetingId);
      detailCache.set(meetingId, detail);
      return detail;
    };
    const warnedAmbiguous = new Set<string>();

    const walk = await walkMeetingPages(ctx, config.jurisdiction, config.bodySlug, bodyEntries, {
      dateOf: (e) => e.date,
      memberOf,
      readPage: (e) => fetchDetail(e.meetingId),
      recordingOf: (detail, entry, pages) => {
        const sameDateSiblings: MeetingDetailFields[] = [];
        for (const [otherEntry, otherDetail] of pages) {
          if (otherEntry.date === entry.date && otherEntry.meetingId !== entry.meetingId) {
            sameDateSiblings.push(otherDetail);
          }
        }
        if (isRelistingOfSibling(detail, sameDateSiblings, policy.meetingType)) {
          return null;
        }
        return effectiveRecording(
          config.jurisdiction,
          entry.date,
          detail,
          sameDateSiblings,
          warnedAmbiguous,
          policy.meetingType,
        );
      },
    });

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: bodyEntries,
      observation: summarizeSharedArchiveObservation(
        bodyEntries,
        aggregatedEntries.length,
        (e) => e.date,
        walk.recordingOf,
      ),
      dateOf: (e) => e.date,
      membersOf: (e) => [memberOf(e)],
      reread: (e) => walk.rereads(e),
      prepare: async ({ known: knownKeys, unseen }): Promise<PlatformResolution<MeetingListEntry>> => {
        let minutesByDate: ReturnType<typeof buildMinutesFilesByDate> | null = null;

        const read = async (entry: MeetingListEntry): Promise<MeetingDraft | PlatformOmission> => {
          const walked = await readMeeting(config.jurisdiction, entry, client, fetchDetail, policy);
          if (await relistsListedMeeting(walked, bodyEntries, fetchDetail, policy.meetingType)) {
            log("info", `provox[${config.jurisdiction}]: meeting ${entry.meetingId} (${entry.date}) posts only the recording another meeting of its date posts an agenda with; left out as a second listing`);
            return {
              name: entry.organizationName,
              date: entry.date,
              keys: [{ keyType: PlatformKeyType.ProvoxMeetingId, keyValue: entry.meetingId }],
              reason: PlatformOmissionReason.DuplicateListing,
            };
          }
          const sameDateSiblings =
            walked.detail.mediaUrl !== null
              ? await Promise.all(
                bodyEntries
                  .filter((other) => other.date === entry.date && other.meetingId !== entry.meetingId)
                  .map((other) => fetchDetail(other.meetingId)),
              )
              : [];
          const videoUrl = effectiveRecording(
            config.jurisdiction,
            entry.date,
            walked.detail,
            sameDateSiblings,
            warnedAmbiguous,
            policy.meetingType,
          );
          const notice = walked.detail.meetingFiles[0];
          const agendaExtractUrl =
            walked.detail.agendaUrl ?? (walked.detail.cancelled && notice !== undefined ? notice.url : null);
          const listedFiles: ListedPlatformFile[] = [
            ...(agendaExtractUrl === null ? [] : [rawListedFile(agendaExtractUrl, "Agenda")]),
            ...(walked.detail.minutesUrl === null ? [] : [rawListedFile(walked.detail.minutesUrl, "Minutes")]),
            ...walked.items.flatMap((item): readonly ListedPlatformFile[] =>
              item.attachments.map((file) => ({ kind: "parsed", file })),
            ),
          ];
          return {
            meeting: {
              jurisdiction: config.jurisdiction,
              bodySlug: config.bodySlug,
              platform: MeetingPlatform.ProvoxIcompass,
              date: walked.date,
              startTime: null,
              location: null,
              name: walked.detail.name,
              agendaUrl: buildMeetingDetailUrl(config.agendasuiteCity, entry.meetingId),
              agendaExtractUrl,
              minutesUrl: walked.detail.minutesUrl,
              videoUrl,
              platformKeys: Object.freeze([
                Object.freeze({
                  keyType: PlatformKeyType.ProvoxMeetingId,
                  keyValue: entry.meetingId,
                }),
              ]),
              agendaItems: walked.items,
              minutesText: null,
              unplacedDocuments: walked.unplaced,
              unservedDocuments: walked.unserved,
              itemsDeferTo: null,
              distinctFrom: [],
              documentAccess: OPEN_DOWNLOAD_ACCESS,
              videoPassword: "",
              scheduled: false,
              scheduledLinks: null,
            },
            typeEvidence: typeEvidenceOf(
              walked.detail.name,
              walked.detail.cancelled,
              walked.detail.comment,
              walked.printedNotice,
            ),
            listedFiles: { kind: "read", files: listedFiles, omissions: [] },
            afterFinalize: null,
          };
        };

        return {
          entries: unseen,
          read,
          supplemental: [],
          after: async (resolved): Promise<PlatformFollowup<MeetingListEntry>> => {
            const newestFirst = [...resolved].sort((a, b) => b.date.localeCompare(a.date));
            const joined = buildMinutesFilesByDate(
              minutesApprovalsOfParsedItems(
                newestFirst.flatMap((m) => m.agendaItems),
                NO_MINUTES_APPROVAL_DECLARATIONS,
              ),
              new Set(bodyEntries.map((e) => e.date)),
              null,
            );
            minutesByDate = joined;
            const settledJoined = bodyEntries.filter((e) => {
              const meetingType = policy.meetingType(typeEvidenceOf(e.organizationName, false, null, null));
              return (
                knownKeys.has(memberOf(e)) &&
                !walk.rereads(e) &&
                minutesUrlForSession(joined, e.date, meetingType) !== null
              );
            });
            if (settledJoined.length === 0) {
              return { entries: [], read };
            }
            const awaiting = await ctx.getPlatformKeysAwaitingMinutes(config.jurisdiction, config.bodySlug);
            const due = settledJoined.filter((e) => awaiting.has(memberOf(e)));
            log(
              "info",
              `provox[${config.jurisdiction}]: ${String(due.length)} of ${String(settledJoined.length)} settled meetings whose minutes ` +
                `${String(resolved.length)} walked meetings approved still await them; re-reading each`,
            );
            return { entries: due, read };
          },
          finish: async (all): Promise<readonly ParsedMeeting[]> => {
            if (minutesByDate === null) {
              throw new Error("PROVOX_APPROVAL_JOIN_UNREAD");
            }
            const joined = minutesByDate;
            return all.map((meeting) => {
              if (meeting.minutesUrl !== null) return meeting;
              const minutesUrl = minutesUrlForSession(joined, meeting.date, meeting.meetingType);
              return minutesUrl === null ? meeting : finalizeParsedMeeting({ ...meeting, minutesUrl });
            });
          },
        };
      },
    };
  },
};

export const parseProvoxStructural = buildPlatformParser(PROVOX_ADAPTER);
