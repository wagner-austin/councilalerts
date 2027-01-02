import { fullYear, joinIsoDate, requireMonthNumber } from "@councilalerts/shared";

export const SORT_HINT_STOPWORDS: ReadonlySet<string> = new Set([
  "recent",
  "latest",
  "newest",
  "last",
]);

const ISO_DATE_PATTERN: RegExp = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/;

const US_DATE_PATTERN: RegExp =
  /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})\b/;

const VERBAL_DATE_PATTERN: RegExp =
  /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i;

interface DateMatch {
  readonly iso: string;
  readonly start: number;
  readonly end: number;
}

export function extractDate(raw: string): DateMatch | undefined {
  const iso = ISO_DATE_PATTERN.exec(raw);
  if (iso !== null && iso[1] !== undefined && iso[2] !== undefined && iso[3] !== undefined) {
    return {
      iso: joinIsoDate(
        Number.parseInt(iso[1], 10),
        Number.parseInt(iso[2], 10),
        Number.parseInt(iso[3], 10),
      ),
      start: iso.index,
      end: iso.index + iso[0].length,
    };
  }
  const us = US_DATE_PATTERN.exec(raw);
  if (us !== null && us[1] !== undefined && us[2] !== undefined && us[3] !== undefined) {
    return {
      iso: joinIsoDate(
        fullYear(us[3]),
        Number.parseInt(us[1], 10),
        Number.parseInt(us[2], 10),
      ),
      start: us.index,
      end: us.index + us[0].length,
    };
  }
  const verbal = VERBAL_DATE_PATTERN.exec(raw);
  if (verbal !== null && verbal[1] !== undefined && verbal[2] !== undefined && verbal[3] !== undefined) {
    return {
      iso: joinIsoDate(
        Number.parseInt(verbal[3], 10),
        requireMonthNumber(verbal[1]),
        Number.parseInt(verbal[2], 10),
      ),
      start: verbal.index,
      end: verbal.index + verbal[0].length,
    };
  }
  return undefined;
}
