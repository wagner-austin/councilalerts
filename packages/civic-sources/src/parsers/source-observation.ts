import { SCORECARD_FLOOR_DATE } from "../source-registry/types/archive-floor.js";
import type { ListedRecording } from "./listed-recordings.js";
import type { UnfiledListing } from "./unfiled-listings.js";

export interface SourceObservation {

  readonly count: number;

  readonly candidateCount: number;

  readonly newestMeetingDate: string | null;

  readonly sinceFloorCount: number;

  readonly recordingsSinceFloor: readonly ListedRecording[] | null;

  readonly unfiled: readonly UnfiledListing[];
}

export function summarizeSourceObservation<T>(
  entries: readonly T[],
  dateOf: (entry: T) => string,
  recordingOf: ((entry: T) => ListedRecording | null) | null,
): SourceObservation {
  return Object.freeze({
    count: entries.length,
    candidateCount: entries.length,
    newestMeetingDate: _newestDate(entries, dateOf),
    sinceFloorCount: _countSinceFloor(entries, dateOf, () => true),
    recordingsSinceFloor: _recordings(entries, dateOf, recordingOf),
    unfiled: Object.freeze([]),
  });
}

export function summarizeSharedArchiveObservation<T>(
  matched: readonly T[],
  candidateCount: number,
  dateOf: (entry: T) => string,
  recordingOf: ((entry: T) => ListedRecording | null) | null,
): SourceObservation {
  if (candidateCount < matched.length) {
    throw new RangeError(
      `summarizeSharedArchiveObservation: candidateCount ` +
        `${String(candidateCount)} is below the matched count ` +
        `${String(matched.length)}: the denominator must be the ` +
        `PRE-filter listing size`,
    );
  }
  return Object.freeze({
    count: matched.length,
    candidateCount,
    newestMeetingDate: _newestDate(matched, dateOf),
    sinceFloorCount: _countSinceFloor(matched, dateOf, () => true),
    recordingsSinceFloor: _recordings(matched, dateOf, recordingOf),
    unfiled: Object.freeze([]),
  });
}

function _recordings<T>(
  entries: readonly T[],
  dateOf: (entry: T) => string,
  recordingOf: ((entry: T) => ListedRecording | null) | null,
): readonly ListedRecording[] | null {
  if (recordingOf === null) return null;

  const pairs = new Set<string>();
  for (const entry of entries) {
    const date = dateOf(entry);
    const listed = recordingOf(entry);
    if (isIsoDay(date) && date >= SCORECARD_FLOOR_DATE && listed !== null) {
      pairs.add(`${listed.member}\u0000${listed.recording}`);
    }
  }
  return Object.freeze(
    [...pairs].sort().map((pair): ListedRecording => {
      const split = pair.indexOf("\u0000");
      return Object.freeze({ member: pair.slice(0, split), recording: pair.slice(split + 1) });
    }),
  );
}

export function _newestDate<T>(
  entries: readonly T[],
  dateOf: (entry: T) => string,
): string | null {
  const newest = entries.map(dateOf).filter(isIsoDay).sort().pop();
  return newest === undefined ? null : newest;
}

function isIsoDay(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date);
}

function _countSinceFloor<T>(
  entries: readonly T[],
  dateOf: (entry: T) => string,
  counted: (entry: T) => boolean,
): number {
  let count = 0;
  for (const entry of entries) {
    const date = dateOf(entry);
    if (isIsoDay(date) && date >= SCORECARD_FLOOR_DATE && counted(entry)) count += 1;
  }
  return count;
}
