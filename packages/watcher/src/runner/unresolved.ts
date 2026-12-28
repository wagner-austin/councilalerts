import type { ParsedMeeting } from "@councilalerts/civic-sources";
import type { ItemsActionFn } from "../actions/types/index.js";

export interface UnresolvedActionBlock {
  readonly actionType: string;
  readonly itemKeys: readonly string[];
  readonly pendingItemKeys: readonly string[];
}

export interface MeetingHoldPartition {
  readonly pending: readonly string[];
  readonly open: readonly UnresolvedMeeting[];
}

export interface UnresolvedMeeting {
  readonly fingerprint: string;
  readonly date: string;
  readonly name: string;
  readonly ingestReportedSuccess: boolean;
  readonly blocks: readonly UnresolvedActionBlock[];
}

export interface FingerprintedMeeting {
  readonly meeting: ParsedMeeting;
  readonly fingerprint: string;
}

export interface ProjectedSubAction {
  readonly result: Awaited<ReturnType<ItemsActionFn>>;
  readonly projection: ReadonlyMap<string, readonly string[]>;
}

export function diagnoseUnresolvedMeetings(
  fingerprinted: readonly FingerprintedMeeting[],
  ingestedFingerprints: readonly string[],
  subActions: readonly ProjectedSubAction[],
  resolvedFingerprints: readonly string[],
): readonly UnresolvedMeeting[] {
  const ingested = new Set<string>(ingestedFingerprints);
  const resolved = new Set<string>(resolvedFingerprints);
  const rows: UnresolvedMeeting[] = [];
  for (const entry of fingerprinted) {
    if (resolved.has(entry.fingerprint)) {
      continue;
    }
    const blocks: UnresolvedActionBlock[] = [];
    for (const sub of subActions) {
      const settled = new Set<string>(sub.result.succeededItemKeys);
      for (const key of sub.result.terminallyFailedItemKeys) {
        settled.add(key);
      }
      const pending = new Set<string>(sub.result.pendingItemKeys);
      const stuck: string[] = [];
      const held: string[] = [];
      for (const [itemKey, fingerprints] of sub.projection.entries()) {
        if (!fingerprints.includes(entry.fingerprint) || settled.has(itemKey)) {
          continue;
        }
        if (pending.has(itemKey)) {
          held.push(itemKey);
        } else {
          stuck.push(itemKey);
        }
      }
      if (stuck.length > 0 || held.length > 0) {
        blocks.push(
          Object.freeze({
            actionType: sub.result.type,
            itemKeys: Object.freeze(stuck),
            pendingItemKeys: Object.freeze(held),
          }),
        );
      }
    }
    rows.push(
      Object.freeze({
        fingerprint: entry.fingerprint,
        date: entry.meeting.date,
        name: entry.meeting.name,
        ingestReportedSuccess: ingested.has(entry.fingerprint),
        blocks: Object.freeze(blocks),
      }),
    );
  }
  return Object.freeze(rows);
}

export function formatUnresolvedMeetings(
  rows: readonly UnresolvedMeeting[],
): string {
  if (rows.length === 0) {
    return "";
  }
  const noun = rows.length === 1 ? "meeting" : "meetings";
  const lines = rows.map((row) => {
    const causes: string[] = [];
    if (!row.ingestReportedSuccess) {
      causes.push("ingest did not report it succeeded");
    }
    for (const block of row.blocks) {
      if (block.itemKeys.length > 0) {
        causes.push(
          `${block.actionType} left ${String(block.itemKeys.length)} item(s) unresolved: ${block.itemKeys.join(", ")}`,
        );
      }
      if (block.pendingItemKeys.length > 0) {
        causes.push(
          `${block.actionType} has ${String(block.pendingItemKeys.length)} item(s) pending in the extraction queue: ${block.pendingItemKeys.join(", ")}`,
        );
      }
    }

    const why = causes.length > 0 ? causes.join("; ") : "no cause identified";
    return ` - ${row.date} ${row.name} [${row.fingerprint}]: ${why}`;
  });
  return `${String(rows.length)} ${noun} dispatched but NOT marked seen (will re-dispatch every poll until resolved):\n${lines.join("\n")}`;
}

export function partitionPendingMeetings(
  rows: readonly UnresolvedMeeting[],
): MeetingHoldPartition {
  const pending: string[] = [];
  const open: UnresolvedMeeting[] = [];
  for (const row of rows) {
    const somePending = row.blocks.some((block) => block.pendingItemKeys.length > 0);
    const nothingStuck = row.blocks.every((block) => block.itemKeys.length === 0);
    if (row.ingestReportedSuccess && somePending && nothingStuck) {
      pending.push(row.fingerprint);
    } else {
      open.push(row);
    }
  }
  return Object.freeze({
    pending: Object.freeze(pending),
    open: Object.freeze(open),
  });
}
