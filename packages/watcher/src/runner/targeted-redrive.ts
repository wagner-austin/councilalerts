import type { ResolvedTargetedMeeting } from "@councilalerts/db";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import { isMember, knownPlatformKeyMember, PlatformKeyType } from "@councilalerts/shared";
import { isBeforeArchiveFloor } from "../parsers/archive-floor.js";

export const MAX_TARGETED_REDRIVE_KEYS = 100;

export function parseTargetedRedriveKeys(
  keys: readonly string[],
  dispatchMaxPerRun: number | null,
): readonly string[] {
  if (keys.length === 0) {
    throw new Error(
      "TARGETED_REDRIVE_EMPTY: platformKeys must contain at least one key_type:key_value entry",
    );
  }
  const limit =
    dispatchMaxPerRun === null
      ? MAX_TARGETED_REDRIVE_KEYS
      : Math.min(MAX_TARGETED_REDRIVE_KEYS, dispatchMaxPerRun);
  if (keys.length > limit) {
    throw new Error(
      `TARGETED_REDRIVE_OVER_LIMIT: received ${String(keys.length)} platform keys; ` +
        `maximum per run is ${String(limit)} — split into batches of at most ${String(limit)}`,
    );
  }
  const seen = new Set<string>();
  const validated: string[] = [];
  for (const key of keys) {
    const sep = key.indexOf(":");
    if (sep <= 0) {
      throw new Error(
        `TARGETED_REDRIVE_INVALID_KEY: expected "<key_type>:<key_value>", got ${JSON.stringify(key)}`,
      );
    }
    const keyType = key.slice(0, sep);
    const keyValue = key.slice(sep + 1);
    if (!isMember(keyType, PlatformKeyType)) {
      throw new Error(
        `TARGETED_REDRIVE_INVALID_KEY: unknown platform key_type ${JSON.stringify(keyType)} in ${JSON.stringify(key)}`,
      );
    }
    if (keyValue.length === 0 || keyValue.trim() !== keyValue) {
      throw new Error(
        `TARGETED_REDRIVE_INVALID_KEY: empty or whitespace-padded key_value in ${JSON.stringify(key)}`,
      );
    }
    if (seen.has(key)) {
      throw new Error(
        `TARGETED_REDRIVE_DUPLICATE_KEY: duplicate platform key ${JSON.stringify(key)}`,
      );
    }
    seen.add(key);
    validated.push(key);
  }
  return Object.freeze(validated);
}

export function resolveTargetBody(
  sourceConfig: Record<string, unknown>,
  watcherName: string,
): { readonly jurisdiction: string; readonly bodySlug: string } {
  const jurisdiction = sourceConfig["jurisdiction"];
  const bodySlug = sourceConfig["bodySlug"];
  if (
    typeof jurisdiction !== "string" ||
    jurisdiction.length === 0 ||
    typeof bodySlug !== "string" ||
    bodySlug.length === 0
  ) {
    throw new Error(
      `TARGETED_REDRIVE_BODY_UNCONFIGURED: watcher "${watcherName}" source_config must declare non-empty jurisdiction and bodySlug`,
    );
  }
  return { jurisdiction, bodySlug };
}

export function subtractPlatformKeys(
  knownKeys: ReadonlySet<string>,
  excludedKeys: ReadonlySet<string>,
): ReadonlySet<string> {
  const remaining = new Set<string>();
  for (const key of knownKeys) {
    if (!excludedKeys.has(key)) {
      remaining.add(key);
    }
  }
  return Object.freeze(remaining);
}

function meetingCarriesAnyKey(
  meeting: ParsedMeeting,
  keys: ReadonlySet<string>,
): boolean {
  return meeting.platformKeys.some((pk) =>
    keys.has(knownPlatformKeyMember(pk.keyType, pk.keyValue)),
  );
}

function findMeetingForTarget(
  meetings: readonly ParsedMeeting[],
  targetKeySet: ReadonlySet<string>,
): ParsedMeeting | undefined {
  return meetings.find((m) => meetingCarriesAnyKey(m, targetKeySet));
}

export function selectTargetedMeetings(
  meetings: readonly ParsedMeeting[],
  targetStoredKeys: ReadonlySet<string>,
): readonly ParsedMeeting[] {
  return Object.freeze(
    meetings.filter((meeting) => meetingCarriesAnyKey(meeting, targetStoredKeys)),
  );
}

export interface TargetPresenceStages {
  readonly rawParsed: readonly ParsedMeeting[];
  readonly testMeetings: readonly ParsedMeeting[];
  readonly afterScheduleTier: readonly ParsedMeeting[];
  readonly afterFilters: readonly ParsedMeeting[];
  readonly archiveFloorDate: string | null;
  readonly dispatchMaxPerRun: number | null;
}

export function assertAllTargetsPresent(
  resolvedTargets: readonly ResolvedTargetedMeeting[],
  stages: TargetPresenceStages,
  watcherName: string,
): void {
  const missing: string[] = [];
  for (const target of resolvedTargets) {
    const keySet = new Set(target.storedKeys);
    if (findMeetingForTarget(stages.afterFilters, keySet) !== undefined) {
      continue;
    }
    const label = target.storedKeys.join("|");
    let reason: string;
    if (findMeetingForTarget(stages.rawParsed, keySet) === undefined) {
      reason = "not emitted by parser";
    } else if (findMeetingForTarget(stages.testMeetings, keySet) !== undefined) {
      reason = "dropped by test-meeting filter";
    } else {
      const matched = findMeetingForTarget(stages.afterScheduleTier, keySet);
      if (matched === undefined) {
        reason = "dropped by schedule-tier horizon";
      } else if (isBeforeArchiveFloor(matched.date, stages.archiveFloorDate)) {
        reason = `dropped by archive floor (${String(stages.archiveFloorDate)})`;
      } else {
        reason = `dropped by dispatchMaxPerRun (${String(stages.dispatchMaxPerRun)})`;
      }
    }
    missing.push(`${label} (${reason})`);
  }
  if (missing.length > 0) {
    throw new Error(
      `TARGETED_REDRIVE_UNKNOWN_KEYS: watcher "${watcherName}" did not keep target meeting(s): ${missing.join(", ")}`,
    );
  }
}
