import type { ParsedMeeting } from "@councilalerts/civic-sources";
import type { ParsedItem } from "../parsers/registry.js";

export function readItemDate(item: ParsedItem): Date | null {
  const metaDate = item.metadata["meetingDate"];
  if (typeof metaDate === "string" && metaDate.length > 0) {
    const parsed = Date.parse(metaDate);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed);
    }
  }
  if (item.publishedAt.length > 0) {
    const parsed = Date.parse(item.publishedAt);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed);
    }
  }
  return null;
}

export function readMeetingDate(meeting: ParsedMeeting): Date | null {
  if (meeting.date.length === 0) return null;
  const parsed = Date.parse(meeting.date);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed);
}

export interface BootstrapFilterResult<T> {
  readonly kept: readonly T[];
  readonly skipped: number;
}

export function applyBootstrapFilters(
  candidates: readonly ParsedItem[],
  bootstrapMaxAgeDays: number | null,
  dispatchMaxPerRun: number | null,
  nowMs: number,
  isBootstrap: boolean,
): BootstrapFilterResult<ParsedItem> {
  let filtered: readonly ParsedItem[] = candidates;
  if (isBootstrap && bootstrapMaxAgeDays !== null) {
    const cutoffMs = nowMs - bootstrapMaxAgeDays * 24 * 60 * 60 * 1000;
    filtered = filtered.filter((item) => {
      const itemDate = readItemDate(item);
      if (itemDate === null) {
        return true;
      }
      return itemDate.getTime() >= cutoffMs;
    });
  }
  if (dispatchMaxPerRun !== null) {
    filtered = filtered.slice(0, dispatchMaxPerRun);
  }
  return Object.freeze({
    kept: Object.freeze([...filtered]),
    skipped: candidates.length - filtered.length,
  });
}

function _newestFirst(meetings: readonly ParsedMeeting[]): readonly ParsedMeeting[] {
  const dated: { readonly meeting: ParsedMeeting; readonly ms: number }[] = [];
  const undated: ParsedMeeting[] = [];
  for (const meeting of meetings) {
    const mDate = readMeetingDate(meeting);
    if (mDate === null) {
      undated.push(meeting);
    } else {
      dated.push({ meeting, ms: mDate.getTime() });
    }
  }

  dated.sort((a, b) => b.ms - a.ms);
  return [...dated.map((entry) => entry.meeting), ...undated];
}

export function applyBootstrapFiltersMeetings(
  candidates: readonly ParsedMeeting[],
  bootstrapMaxAgeDays: number | null,
  dispatchMaxPerRun: number | null,
  nowMs: number,
  isBootstrap: boolean,
  archiveFloorDate: string | null,
): BootstrapFilterResult<ParsedMeeting> {
  let filtered: readonly ParsedMeeting[] = candidates;
  if (archiveFloorDate !== null) {
    const floorMs = Date.parse(archiveFloorDate);
    filtered = filtered.filter((meeting) => {
      const mDate = readMeetingDate(meeting);
      if (mDate === null) return true;
      return mDate.getTime() >= floorMs;
    });
  }
  if (isBootstrap && bootstrapMaxAgeDays !== null) {
    const cutoffMs = nowMs - bootstrapMaxAgeDays * 24 * 60 * 60 * 1000;
    filtered = filtered.filter((meeting) => {
      const mDate = readMeetingDate(meeting);
      if (mDate === null) return true;
      return mDate.getTime() >= cutoffMs;
    });
  }
  filtered = _newestFirst(filtered);
  if (dispatchMaxPerRun !== null) {
    filtered = filtered.slice(0, dispatchMaxPerRun);
  }
  return Object.freeze({
    kept: Object.freeze([...filtered]),
    skipped: candidates.length - filtered.length,
  });
}
