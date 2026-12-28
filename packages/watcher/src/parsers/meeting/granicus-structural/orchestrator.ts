import {
  buildGranicusHost,
  isNoticePosting,
  MeetingType,
  listedRecording,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { parseGranicusStructuralSourceConfig } from "@councilalerts/civic-sources";
import { createRealLaserfichePortalClient } from "../../../clients/laserfiche-portal/client.js";
import { laserficheEntryPartsReader } from "../../../clients/laserfiche-portal/entry-parts.js";
import { laserficheFolderReader } from "../../../clients/laserfiche-portal/folder-links.js";
import type { MeetingListEntry } from "../../../clients/granicus/meeting-list-walker.js";
import type { MeetingDraft, PlatformAdapter, PlatformFollowup, PlatformPolicy, PlatformResolution } from "../platform-adapter.js";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import { PLATFORM_POLICY } from "../meeting-draft.js";
import { buildPlatformParser, PLATFORM_RESOLVE_CONCURRENCY } from "../platform-runner.js";
import {
  createStructuredLogger,
  realSleep,
  type PlatformKey,
  knownPlatformKeyMember,
  PlatformKeyType,
} from "@councilalerts/shared";

import { createRealGranicusClient } from "../../../clients/granicus/client.js";
import { listingFirst, readMinutesHost, type MeetingMinutes, type HostedMinutes } from "../hosted-minutes.js";
import { approvedMinutes, withApprovedMinutes } from "./minutes-approvals.js";
import {
  fileClipsByLegistarEvents,
  granicusPlatformKeys,
  namedByAnEvent,
  readLegistarRecordingEvents,
} from "./legistar-events.js";
import { withoutRelistedClips } from "./relisted-clips.js";
import { resolveEntry } from "./resolve-entry.js";

const log = createStructuredLogger("watcher");

const UNNAMED_EVENT: RegExp = /^\s*(?:new event)?\s*$/i;
const SUBCOMMITTEE_NAME: RegExp = /\bsubcommittee\b/i;
const GRANICUS_EXPORT_NAME: RegExp = /_Granicus\s+Export\b/i;

function isClipOnlyExport(entry: MeetingListEntry): boolean {
  return GRANICUS_EXPORT_NAME.test(entry.name) && entry.eventId === null && entry.agendaUrl === null && entry.minutesUrl === null;
}

export function isKnownMember(entry: MeetingListEntry, members: ReadonlySet<string>): boolean {
  return (
    (entry.eventId !== null && members.has(knownPlatformKeyMember(PlatformKeyType.GranicusEventId, entry.eventId))) ||
    (entry.clipId !== null && members.has(knownPlatformKeyMember(PlatformKeyType.GranicusClipId, entry.clipId)))
  );
}

export function asBodysMeeting(
  entry: MeetingListEntry,
  bodySlug: string,
  resolveType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): MeetingListEntry {
  const bodyName = bodySlug.replaceAll("-", " ");
  return {
    ...entry,
    meetingType: resolveType({
      name: entry.name,
      declared: null,
      cancelled: entry.meetingType === MeetingType.Cancelled,
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: null,
      bodyName,
    }),
  };
}

export const GRANICUS_ADAPTER: PlatformAdapter<MeetingListEntry> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseGranicusStructuralSourceConfig(sourceConfig);
    const client = createRealGranicusClient(
      buildGranicusHost(config.granicusSubdomain),
      config.jurisdiction,
      config.granicusSubdomain,
      config.viewId,
      ctx.httpClient,
      policy.meetingType,
    );

    const listed = await client.fetchMeetings();

    const titleFilter =
      config.titlePattern === undefined ? undefined : new RegExp(config.titlePattern, "i");
    const legistarEvents = await readLegistarRecordingEvents(config.legistarRecordings, ctx);

    const isSubcommitteeBody = config.bodySlug.includes("subcommittee");
    const named = listed.filter(
      (entry) =>
        !UNNAMED_EVENT.test(entry.name) &&
      (isSubcommitteeBody || !SUBCOMMITTEE_NAME.test(entry.name)) &&
      !isClipOnlyExport(entry),
    );

    const lastMeetingDate = config.lastMeetingDate;

    const relisted = await withoutRelistedClips(
      (titleFilter === undefined
        ? named
        : named.filter((entry) => titleFilter.test(entry.name) || namedByAnEvent(entry, legistarEvents))
      )
        .filter((entry) => lastMeetingDate === null || entry.date <= lastMeetingDate)
        .map((entry) => asBodysMeeting(entry, config.bodySlug, policy.meetingType)),
      (agendaUrl) => client.agendaLanding(agendaUrl),
    );

    const filed = await fileClipsByLegistarEvents(relisted, legistarEvents, (agendaUrl) =>
      client.agendaLanding(agendaUrl),
    );
    const rawEntries = filed.entries;
    const keysOf = (entry: MeetingListEntry, eventId: string | null): readonly PlatformKey[] =>
      granicusPlatformKeys(eventId, entry.clipId, filed.legistarEventOf.get(entry) ?? null);

    const observation = Object.freeze({
      ...summarizeSourceObservation(
        rawEntries.filter((entry) => !isNoticePosting(entry.name)),
        (entry) => entry.date,

        (entry) =>
          entry.clipId === null
            ? null
            : listedRecording(entry.videoUrl, knownPlatformKeyMember(PlatformKeyType.GranicusClipId, entry.clipId)),
      ),
      unfiled: filed.unfiled,
    });
    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: rawEntries,
      observation,
      dateOf: (entry) => entry.date,
      membersOf: (entry) => keysOf(entry, entry.eventId)
        .filter((key) => key.keyType !== PlatformKeyType.LegistarEventId)
        .map((key) => knownPlatformKeyMember(key.keyType, key.keyValue)),
      reread: () => false,
      prepare: async ({ known: knownKeys, floor, sinceFloor, unseen: entries }): Promise<PlatformResolution<MeetingListEntry>> => {

        const beforeFloorCount = rawEntries.length - sinceFloor.length;
        const skippedCount = sinceFloor.length - entries.length;

        const unsettled = new Set(entries);
        const awaiting =
          config.minutesHost === null && config.minutesApprovals === null
            ? null
            : await ctx.getPlatformKeysAwaitingMinutes(config.jurisdiction, config.bodySlug);
        const settledAwaiting =
          awaiting === null
            ? []
            : sinceFloor.filter((entry) => !unsettled.has(entry) && entry.minutesUrl === null && isKnownMember(entry, awaiting));
        const { meetingMinutes, printedMinutes, documentAccessFor, due, unlisted } = await readMinutesHost(
          config.minutesHost,
          (host) => createRealLaserfichePortalClient(config.jurisdiction, host.baseUrl, host.repo, ctx.httpClient, ctx.wafFiles, realSleep),
          {
            jurisdiction: config.jurisdiction,
            bodySlug: config.bodySlug,
            listed: rawEntries.filter((entry) => !isNoticePosting(entry.name)),
            settledAwaiting,
            heldMinutes: () => ctx.getHeldMinutesUrls(config.jurisdiction, config.bodySlug),
            kindOf: (entry) => entry.meetingType,
            keysOf: (entry) => keysOf(entry, entry.eventId),
            floor,
            through: lastMeetingDate,
            knownKeys,
          },
        );
        const toResolve = [...entries, ...due];
        log(
          "info",
          `[granicus-structural] ${config.jurisdiction}/${config.bodySlug}: ` +
      `${String(listed.length)} meetings listed, ` +
      `${String(listed.length - named.length)} not yet named, ` +
      `${String(named.length - relisted.length)} other bodies' (titlePattern), ` +
      `${String(filed.unfiled.length)} filed as no meeting (unfiled, each named on the run with its rule), ` +
      `${String(beforeFloorCount)} before the archive floor (${floor === null ? "none" : floor}), ` +
      `${String(skippedCount)} skipped (already-parsed historical), ` +
      `${String(due.length)} settled meetings re-read for minutes the host now names ` +
      `(${String(settledAwaiting.length)} awaiting minutes; a host owning the minutes also re-reads those holding another link), ` +
      `${String(unlisted.length)} unlisted meetings the host files minutes for, ` +
      `${String(toResolve.length)} need resolve with concurrency=${String(PLATFORM_RESOLVE_CONCURRENCY)}`,
        );

        const readFolder = laserficheFolderReader(config.jurisdiction, ctx.httpClient, ctx.wafFiles);
        const entryParts = laserficheEntryPartsReader(
          config.jurisdiction,
          ctx.httpClient,
          ctx.wafFiles,
          ctx.getWholeRenderRefusals,
        );
        const resolver =
          (minutesFor: MeetingMinutes) =>
            (entry: MeetingListEntry): Promise<MeetingDraft> =>
              resolveEntry(
                entry,
                client,
                config.jurisdiction,
                config.bodySlug,
                config.agendaHost,
                config.minutesApprovals,
                minutesFor,
                { printedMinutes, documentAccessFor },
                readFolder,
                entryParts,
                config.itemsDeferTo,
                keysOf,
                policy,
              );
        const approvals = config.minutesApprovals;
        let approved: HostedMinutes | null = null;
        return {
          entries: toResolve,
          read: resolver(meetingMinutes),
          supplemental: unlisted,
          after: approvals === null ? null : async (resolved): Promise<PlatformFollowup<MeetingListEntry>> => {
            const join = approvedMinutes(resolved, approvals, new Set(sinceFloor.map((entry) => entry.date)));
            approved = join;
            const alreadyResolved = new Set(toResolve);
            const dueApproved = settledAwaiting.filter(
              (entry) => !alreadyResolved.has(entry) && join(entry.date, entry.meetingType) !== null,
            );
            return { entries: dueApproved, read: resolver(listingFirst(join)) };
          },
          finish: approvals === null ? null : async (meetings): Promise<readonly ParsedMeeting[]> => {
            if (approved === null) throw new Error("GRANICUS_APPROVAL_JOIN_UNREAD");
            return withApprovedMinutes(meetings, approved);
          },
        };
      },
    };
  },
};

export const parseGranicusStructural = buildPlatformParser(GRANICUS_ADAPTER);
