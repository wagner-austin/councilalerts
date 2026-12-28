import type { ParsedMeeting } from "@councilalerts/civic-sources";
import { createStructuredLogger, knownPlatformKeyMember } from "@councilalerts/shared";
import { mapBoundedConcurrency } from "../../bounded-concurrency.js";
import type { ParserContext } from "../registry.js";
import type { PlatformReading, PlatformAdapter } from "./platform-adapter.js";
import { finalizeMeetingDraft, PLATFORM_POLICY } from "./meeting-draft.js";
import { selectPlatformEntries } from "./platform-selection.js";

export const PLATFORM_RESOLVE_CONCURRENCY = 2;
const log = createStructuredLogger("watcher");

async function resolveEntries<T>(
  entries: readonly T[],
  read: (entry: T) => Promise<PlatformReading>,
  label: string,
): Promise<readonly ParsedMeeting[]> {
  let completed = 0;
  const readings = await mapBoundedConcurrency(entries, PLATFORM_RESOLVE_CONCURRENCY, async (entry) => {
    const reading = await read(entry);
    if ("reason" in reading) {

      log("info", `[platform-runner] omission ${JSON.stringify(reading)}`);
      return null;
    }
    const meeting = await finalizeMeetingDraft(reading);
    completed++;
    if (completed % 100 === 0) {
      log("info", `[platform-runner] ${label}: ${String(completed)}/${String(entries.length)} meetings resolved`);
    }
    return meeting;
  });
  return readings.filter((meeting) => meeting !== null);
}

function identities(meetings: readonly ParsedMeeting[]): string {
  return JSON.stringify(meetings.map((meeting) => [
    meeting.jurisdiction, meeting.bodySlug,
    meeting.platformKeys.map((key) => knownPlatformKeyMember(key.keyType, key.keyValue)).sort(),
  ]));
}

export function buildPlatformParser<T>(adapter: PlatformAdapter<T>) {
  return async (
    sourceConfig: Record<string, unknown>,
    ctx: ParserContext,
  ): Promise<readonly ParsedMeeting[]> => {
    const listing = await adapter.open(sourceConfig, ctx, PLATFORM_POLICY);
    const known = await ctx.getKnownPlatformKeys(listing.jurisdiction, listing.bodySlug, listing.observation);
    const rules = {
      floor: ctx.archiveFloorDate,
      known,
      dateOf: listing.dateOf,
      membersOf: listing.membersOf,
      reread: listing.reread,
    };
    const selection = {
      known,
      floor: ctx.archiveFloorDate,
      sinceFloor: selectPlatformEntries(listing.entries, { ...rules, known: new Set<string>() }),
      unseen: selectPlatformEntries(listing.entries, rules),
    };
    const resolution = await listing.prepare(selection);
    const label = `${listing.jurisdiction}/${listing.bodySlug}`;
    const resolved = await resolveEntries(resolution.entries, resolution.read, label);
    const followup = resolution.after === null ? null : await resolution.after(resolved);
    const reread = followup === null ? [] : await resolveEntries(followup.entries, followup.read, label);
    const all = [...resolved, ...reread, ...resolution.supplemental];
    const finished = resolution.finish === null ? all : await resolution.finish(all);
    if (identities(all) !== identities(finished)) {
      throw new Error(`PLATFORM_FINISH_CHANGED_MEETING_KEYS: ${label}`);
    }
    return Object.freeze([...finished]);
  };
}
