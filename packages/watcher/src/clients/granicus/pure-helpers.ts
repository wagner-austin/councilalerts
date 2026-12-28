import {
  DATE_PATTERN,
  NUMERIC_DATE_PATTERN,
  NAMED_ISO_DATE_PATTERN,
  NAMED_ISO_DATE_TIME_PATTERN,
  MEETING_NAME_MAX_LENGTH,
} from "./constants.js";
import { requireMatchGroup, fullYear, joinIsoDate, requireMonthNumber } from "@councilalerts/shared";
import { parseWallClockTime } from "@councilalerts/civic-sources";

export function parseDate(text: string): string | null {
  const cleaned = text.replace(/ /g, " ");
  const match = DATE_PATTERN.exec(cleaned);
  if (match === null) {
    return null;
  }
  return joinIsoDate(
    requireMatchGroup(match, 3),
    requireMonthNumber(requireMatchGroup(match, 1)),
    requireMatchGroup(match, 2),
  );
}

export function parsePostedDate(text: string): string | null {
  const named = parseDate(text);
  if (named !== null) return named;
  const match = NUMERIC_DATE_PATTERN.exec(text);
  if (match === null) return null;
  return joinIsoDate(fullYear(requireMatchGroup(match, 3)), requireMatchGroup(match, 1), requireMatchGroup(match, 2));
}

export function parseNamedDate(name: string): string | null {
  const match = NAMED_ISO_DATE_PATTERN.exec(name);
  if (match === null) {
    return null;
  }
  const iso = `${requireMatchGroup(match, 1)}-${requireMatchGroup(match, 2)}-${requireMatchGroup(match, 3)}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) ? iso : null;
}

export function parseNamedStartTime(name: string, field: string): string | null {
  const match = NAMED_ISO_DATE_TIME_PATTERN.exec(name);
  if (match === null) {
    return null;
  }
  return parseWallClockTime(requireMatchGroup(match, 1), field);
}

export function parseEventCellStartTime(text: string, field: string): string | null {
  const dateMatch = DATE_PATTERN.exec(text);
  if (dateMatch === null) {
    return null;
  }
  const tail = text.slice(dateMatch.index + dateMatch[0].length);
  const sep = /^\s*-\s*(.+)$/.exec(tail);
  if (sep === null) {
    return null;
  }
  return parseWallClockTime(requireMatchGroup(sep, 1), field);
}

export function extractRegexGroup(
  pattern: RegExp,
  text: string,
): string | null {
  const match = pattern.exec(text);
  if (match === null) {
    return null;
  }
  return requireMatchGroup(match, 1);
}

export function stripWindowsMediaPlayerSuffix(name: string): string {
  const trimmed = name
    .replace(/\s*Open Only in Windows Media Player\s*$/i, "")
    .trim();
  return trimmed;
}

export function truncateMeetingName(name: string): string {
  if (name.length > MEETING_NAME_MAX_LENGTH) {
    return name.slice(0, MEETING_NAME_MAX_LENGTH);
  }
  return name;
}
