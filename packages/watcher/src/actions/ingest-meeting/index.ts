import {
  findPlatformKeysWithStoredAgendaItems,
  findUnheldListedNoticesWithPrimary,
  storedAgendaItemsKeyMember,
  unheldListedNoticeKey,
  withTenantTransaction,
  type DbPool,
  type StoredAgendaItemsKeyCandidate,
  type UnheldListedNoticeCandidate,
} from "@councilalerts/db";
import {
  isProceduralNotice,
  isProceduralNoticeMeeting,
  minutesDeferToForWatcher,
  type ParsedMeeting,
} from "@councilalerts/civic-sources";
import { knownPlatformKeyMember } from "@councilalerts/shared";
import { ingestionTierForWatcher } from "../../runner/schedule-tier.js";
import type {
  ActionContext,
  IngestMeetingActionResult,
  MeetingFailure,
  MeetingsActionFn,
  MeetingsActionInput,
} from "../types/index.js";
import type {
  IngestMeetingFailure,
  IngestMeetingInput,
  IngestMeetingResult,
} from "./types.js";
import {
  assertMeetingAllowedForTier,
  processOneMeeting,
} from "./process-one-meeting.js";
import {
  attachProceduralNotice,
  groupKeyForMeeting,
  noticeAttachmentUrl,
} from "./procedural-notices.js";
import {
  _computeSucceededFingerprints,
  _computeTerminallyFailedFingerprints,
  _toMeetingFailure,
  meetingIdentityKey,
  minutesDigestOf,
} from "./fingerprint.js";
import {
  checkRenamedInPlace,
  checkZeroItemsAfterIngest,
} from "./alerts.js";

export type {
  IngestMeetingInput,
  IngestMeetingFailure,
  IngestMeetingResult,
} from "./types.js";
export {
  fingerprintMeeting,
  fingerprintParsedMeeting,
  meetingIdentityKey,
  minutesDigestOf,
} from "./fingerprint.js";
export {
  collectListedNotices,
  noticeAttachmentUrl,
} from "./procedural-notices.js";
export type { ListedNoticesIndex } from "./procedural-notices.js";
export {
  checkRenamedInPlace,
  checkZeroItemsAfterIngest,
} from "./alerts.js";
export {
  assertMeetingAllowedForTier,
  ScheduleTierNonScheduledMeetingError,
} from "./process-one-meeting.js";

function _toIngestFailure(
  meeting: ParsedMeeting,
  error: string,
  terminal: boolean,
): IngestMeetingFailure {
  return Object.freeze({
    jurisdiction: meeting.jurisdiction,
    bodySlug: meeting.bodySlug,
    date: meeting.date,
    name: meeting.name,
    contentDigest: meeting.contentDigest,
    minutesUrl: meeting.minutesUrl,
    videoUrl: meeting.videoUrl,
    minutesDigest: minutesDigestOf(meeting),
    error,
    terminal,
  });
}

function _mergeProtectedNoticeUrls(
  base: ReadonlyMap<string, ReadonlySet<string>> | undefined,
  chosenNotices: readonly ParsedMeeting[],
): ReadonlyMap<string, ReadonlySet<string>> {
  const merged = new Map<string, Set<string>>();
  if (base !== undefined) {
    for (const [key, urls] of base) {
      merged.set(key, new Set(urls));
    }
  }
  for (const notice of chosenNotices) {
    const url = noticeAttachmentUrl(notice);
    if (url === null) continue;
    const key = groupKeyForMeeting(notice);
    const urls = merged.get(key);
    if (urls === undefined) {
      merged.set(key, new Set([url]));
    } else {
      urls.add(url);
    }
  }
  return merged;
}

export async function ingestMeeting(
  pool: DbPool,
  input: IngestMeetingInput,
): Promise<IngestMeetingResult> {

  for (const meeting of input.meetings) {
    assertMeetingAllowedForTier(meeting, input.ingestionTier);
  }

  const failures: IngestMeetingFailure[] = [];
  const noticeShapedWithKeys: ParsedMeeting[] = [];
  const storedItemKeyCandidates: StoredAgendaItemsKeyCandidate[] = [];
  for (const meeting of input.meetings) {
    if (
      !meeting.scheduled &&
      isProceduralNoticeMeeting(meeting.name, meeting.agendaItems.length) &&
      meeting.platformKeys.length > 0
    ) {
      noticeShapedWithKeys.push(meeting);
      for (const pk of meeting.platformKeys) {
        storedItemKeyCandidates.push({
          jurisdiction: meeting.jurisdiction,
          bodySlug: meeting.bodySlug,
          keyType: pk.keyType,
          keyValue: pk.keyValue,
        });
      }
    }
  }

  let storedItemKeys: ReadonlySet<string> = new Set();
  const failedLookupNotices = new Set<ParsedMeeting>();
  if (storedItemKeyCandidates.length > 0) {
    const lookupResult = await withTenantTransaction(
      pool,
      input.tenantId,
      (client) =>
        findPlatformKeysWithStoredAgendaItems(client, {
          tenantId: input.tenantId,
          candidates: storedItemKeyCandidates,
        }),
    );
    if (!lookupResult.ok) {
      for (const meeting of noticeShapedWithKeys) {
        failures.push(_toIngestFailure(meeting, lookupResult.error, false));
        failedLookupNotices.add(meeting);
      }
    } else {
      storedItemKeys = lookupResult.value;
    }
  }

  const realMeetings: {
    readonly meeting: ParsedMeeting;
    readonly knownByStoredItemsWithEmptyParse: boolean;
  }[] = [];
  const chosenNotices: ParsedMeeting[] = [];
  let meetingsRenamedInPlace = 0;
  for (const meeting of input.meetings) {
    if (failedLookupNotices.has(meeting)) {
      continue;
    }
    const isNoticeShaped =
      !meeting.scheduled &&
      isProceduralNoticeMeeting(meeting.name, meeting.agendaItems.length);
    const hasStoredItems =
      isNoticeShaped &&
      meeting.platformKeys.some((pk) =>
        storedItemKeys.has(
          storedAgendaItemsKeyMember(
            meeting.jurisdiction,
            meeting.bodySlug,
            pk.keyType,
            pk.keyValue,
          ),
        ),
      );
    if (isNoticeShaped && !hasStoredItems) {
      chosenNotices.push(meeting);
    } else {
      if (!meeting.scheduled && isProceduralNotice(meeting.name)) {
        meetingsRenamedInPlace += 1;
      }
      realMeetings.push({
        meeting,
        knownByStoredItemsWithEmptyParse: hasStoredItems,
      });
    }
  }
  const protectedNoticeUrlsByGroup = _mergeProtectedNoticeUrls(
    input.protectedNoticeUrlsByGroup,
    chosenNotices,
  );
  const logSettledNotice = input.logSettledNotice ?? console.info;

  const resolvedMeetingIds = new Map<string, number>();
  let meetingsInserted = 0;
  let meetingsExisting = 0;
  let meetingsReconciled = 0;
  let agendaItemsInserted = 0;
  let attachmentsInserted = 0;
  let reconcileAgendaItemsInserted = 0;
  let reconcileAgendaItemsUpdated = 0;
  let reconcileAgendaItemsDeleted = 0;
  let reconcileAttachmentsInserted = 0;
  let reconcileAttachmentsUpdated = 0;
  let reconcileAttachmentsDeleted = 0;
  let syntheticMinutesWritten = 0;
  let meetingsAbsorbedProceduralNotice = 0;
  let meetingsSkippedProceduralNotice = 0;
  let meetingsNoUrlProceduralNotice = 0;

  for (const { meeting, knownByStoredItemsWithEmptyParse } of realMeetings) {
    const protectedNoticeUrls = protectedNoticeUrlsByGroup.get(groupKeyForMeeting(meeting));
    const result = await withTenantTransaction(
      pool,
      input.tenantId,
      (client) =>
        processOneMeeting(
          client,
          input.tenantId,
          meeting,
          input.minutesDeferTo,
          input.ingestionTier,
          knownByStoredItemsWithEmptyParse,
          protectedNoticeUrls,
        ),
    );
    if (!result.ok) {
      failures.push(_toIngestFailure(meeting, result.error, false));
    } else if (result.value.kind === "provenance-conflict") {
      failures.push(_toIngestFailure(meeting, result.value.message, true));
    } else {
      resolvedMeetingIds.set(meetingIdentityKey(meeting), result.value.meetingId);
      if (result.value.isNew) {
        meetingsInserted += 1;
      } else if (result.value.reconcile !== null) {
        meetingsReconciled += 1;
      } else {
        meetingsExisting += 1;
      }
      agendaItemsInserted += result.value.agendaItemsInserted;
      attachmentsInserted += result.value.attachmentsInserted;
      const reconcile = result.value.reconcile;
      if (reconcile !== null) {
        reconcileAgendaItemsInserted += reconcile.itemsInserted;
        reconcileAgendaItemsUpdated += reconcile.itemsUpdated;
        reconcileAgendaItemsDeleted += reconcile.itemsDeleted;
        reconcileAttachmentsInserted += reconcile.attachmentsInserted;
        reconcileAttachmentsUpdated += reconcile.attachmentsUpdated;
        reconcileAttachmentsDeleted += reconcile.attachmentsDeleted;
      }
      if (result.value.syntheticMinutesWritten) {
        syntheticMinutesWritten += 1;
      }
    }
  }

  for (const notice of chosenNotices) {
    const txResult = await withTenantTransaction(
      pool,
      input.tenantId,
      (client) => attachProceduralNotice(client, input.tenantId, notice),
    );
    if (!txResult.ok) {
      failures.push(_toIngestFailure(notice, txResult.error, false));
    } else if (txResult.value.kind === "attached") {
      meetingsAbsorbedProceduralNotice += 1;
      agendaItemsInserted += txResult.value.agendaItemsInserted;
      attachmentsInserted += txResult.value.attachmentsInserted;
    } else if (txResult.value.kind === "already-held") {
      meetingsAbsorbedProceduralNotice += 1;
    } else if (txResult.value.kind === "no-url") {
      meetingsNoUrlProceduralNotice += 1;
    } else if (txResult.value.kind === "settled-posting") {
      meetingsSkippedProceduralNotice += 1;
      logSettledNotice(
        `[ingest_meeting] settled procedural notice posting without meeting: ` +
          `${notice.jurisdiction}.${notice.bodySlug} date=${txResult.value.date} ` +
          `key=${txResult.value.key} ("${txResult.value.name}")`,
      );
    } else {
      failures.push(_toIngestFailure(notice, txResult.value.message, false));
    }
  }

  if (input.listedNotices !== undefined) {
    const excludedUrlKeys = new Set<string>();
    for (const notice of [...chosenNotices, ...failedLookupNotices]) {
      const url = noticeAttachmentUrl(notice);
      if (url !== null) {
        excludedUrlKeys.add(
          unheldListedNoticeKey(
            notice.jurisdiction,
            notice.bodySlug,
            notice.date,
            url,
          ),
        );
      }
    }
    const unselectedByKey = new Map<string, ParsedMeeting>();
    const candidates: UnheldListedNoticeCandidate[] = [];
    for (const notice of input.listedNotices) {
      const url = noticeAttachmentUrl(notice);
      if (url === null) continue;
      const key = unheldListedNoticeKey(
        notice.jurisdiction,
        notice.bodySlug,
        notice.date,
        url,
      );
      if (excludedUrlKeys.has(key) || unselectedByKey.has(key)) continue;
      unselectedByKey.set(key, notice);
      candidates.push({
        jurisdiction: notice.jurisdiction,
        bodySlug: notice.bodySlug,
        date: notice.date,
        url,
        platformKeys: notice.platformKeys.map((pk) =>
          knownPlatformKeyMember(pk.keyType, pk.keyValue),
        ),
      });
    }
    if (candidates.length > 0) {
      const probeResult = await withTenantTransaction(
        pool,
        input.tenantId,
        (client) =>
          findUnheldListedNoticesWithPrimary(client, {
            tenantId: input.tenantId,
            candidates,
          }),
      );
      if (!probeResult.ok) {
        for (const notice of unselectedByKey.values()) {
          failures.push(_toIngestFailure(notice, probeResult.error, false));
        }
      } else {
        for (const [key, notice] of unselectedByKey) {
          if (!probeResult.value.has(key)) continue;
          const txResult = await withTenantTransaction(
            pool,
            input.tenantId,
            (client) => attachProceduralNotice(client, input.tenantId, notice),
          );
          if (!txResult.ok) {
            failures.push(_toIngestFailure(notice, txResult.error, false));
          } else if (txResult.value.kind === "attached") {
            meetingsAbsorbedProceduralNotice += 1;
            agendaItemsInserted += txResult.value.agendaItemsInserted;
            attachmentsInserted += txResult.value.attachmentsInserted;
          }
        }
      }
    }
  }

  return Object.freeze({
    attempted: input.meetings.length,
    succeeded: meetingsInserted + meetingsExisting + meetingsReconciled,
    meetingsInserted,
    meetingsExisting,
    meetingsReconciled,
    agendaItemsInserted,
    attachmentsInserted,
    reconcileAgendaItemsInserted,
    reconcileAgendaItemsUpdated,
    reconcileAgendaItemsDeleted,
    reconcileAttachmentsInserted,
    reconcileAttachmentsUpdated,
    reconcileAttachmentsDeleted,
    syntheticMinutesWritten,
    meetingsAbsorbedProceduralNotice,
    meetingsSkippedProceduralNotice,
    meetingsNoUrlProceduralNotice,
    meetingsRenamedInPlace,
    resolvedMeetingIds,
    failures: Object.freeze([...failures]),
  });
}

export const ingestMeetingAction: MeetingsActionFn = async (
  input: MeetingsActionInput,
  ctx: ActionContext,
): Promise<IngestMeetingActionResult> => {
  const minutesDeferTo = minutesDeferToForWatcher(ctx.sourceRegistry, input.watcher.name);
  const ingestionTier = ingestionTierForWatcher(ctx.sourceRegistry, input.watcher.name);
  const result = await ingestMeeting(ctx.pool, {
    tenantId: input.tenantId,
    meetings: input.meetings,
    ingestionTier,
    ...(minutesDeferTo === null ? {} : { minutesDeferTo }),
    ...(input.protectedNoticeUrlsByGroup === undefined
      ? {}
      : { protectedNoticeUrlsByGroup: input.protectedNoticeUrlsByGroup }),
    ...(input.listedNotices === undefined
      ? {}
      : { listedNotices: input.listedNotices }),
  });
  const failures: readonly MeetingFailure[] = Object.freeze(
    result.failures.map(_toMeetingFailure),
  );
  checkZeroItemsAfterIngest(input.meetings, result.agendaItemsInserted, console.warn);
  checkRenamedInPlace(
    result.meetingsRenamedInPlace,
    input.meetings,
    console.info,
  );
  return Object.freeze({
    ...result,
    type: "ingest_meeting",
    succeededFingerprints: _computeSucceededFingerprints(
      input.meetings,
      failures,
    ),
    terminallyFailedFingerprints: _computeTerminallyFailedFingerprints(
      input.meetings,
      failures,
    ),
    failures,
  });
};
