import { type MeetingType, meetingTypesNamed } from "./meeting-type.js";
import { calendarIsoDate, fullYear, requireMonthNumber } from "@councilalerts/shared";

const _ISO_DATE: RegExp = /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g;

const _NUMERIC_MDY: RegExp = /(?<!\d)(\d{1,2})[-./](\d{1,2})(?:--?|[./])(\d{4}|\d{2})(?!\d)/g;

const _COMPACT_MDY: RegExp = /(?<!\d)(\d{2})(\d{2})(\d{4})(?!\d)/g;

const _NAMED_MONTH: RegExp =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,\s*|\s+)(\d{4})(?!\d)/gi;

const _NAMED_MONTH_DAY: RegExp = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?![a-z0-9])(?!\s*,?\s*\d{4})/gi;

const _YEAR: RegExp = /(?<!\d)(?:19|20)\d{2}(?!\d)/g;

export function extractIsoDates(text: string): readonly string[] {
  const found: string[] = [];
  const add = (iso: string | null): void => {
    if (iso !== null && !found.includes(iso)) found.push(iso);
  };
  for (const m of text.matchAll(_ISO_DATE)) {
    add(calendarIsoDate(Number(m[1]), Number(m[2]), Number(m[3])));
  }
  for (const m of text.matchAll(_NUMERIC_MDY)) {
    add(calendarIsoDate(fullYear(String(m[3])), Number(m[1]), Number(m[2])));
  }
  for (const m of text.matchAll(_COMPACT_MDY)) {
    add(calendarIsoDate(Number(m[3]), Number(m[1]), Number(m[2])));
  }
  for (const m of text.matchAll(_NAMED_MONTH)) {
    const month = requireMonthNumber(String(m[1]));
    add(calendarIsoDate(Number(m[3]), month, Number(m[2])));
  }
  return Object.freeze(found);
}

const _MINUTES_CODE: RegExp = /(?<![A-Za-z0-9])M0?(\d{2})(\d{2})(\d{2})(?!\d)/g;

const _COMPACT_SHORT_MDY: RegExp = /(?<!\d)(\d{2})(\d{2})(\d{2})(?!\d)/g;

export function extractCompactShortDates(name: string): readonly string[] {
  const found: string[] = [];
  for (const m of name.matchAll(_COMPACT_SHORT_MDY)) {
    const iso = calendarIsoDate(fullYear(String(m[3])), Number(m[1]), Number(m[2]));
    if (iso !== null && !found.includes(iso)) found.push(iso);
  }
  return Object.freeze(found);
}

export function extractMinutesCodeDates(name: string): readonly string[] {
  const found: string[] = [];
  for (const m of name.matchAll(_MINUTES_CODE)) {
    const [first, second, third] = [String(m[1]), String(m[2]), String(m[3])];
    for (const iso of [
      calendarIsoDate(fullYear(third), Number(first), Number(second)),
      calendarIsoDate(fullYear(first), Number(second), Number(third)),
    ]) {
      if (iso !== null && !found.includes(iso)) found.push(iso);
    }
  }
  return Object.freeze(found);
}

export function extractDatesWithTitleYear(name: string, approvalTitle: string): readonly string[] {
  const years = new Set(Array.from(approvalTitle.matchAll(_YEAR), (m) => Number(m[0])));
  const [year, ...moreYears] = years;
  if (year === undefined || moreYears.length > 0) return Object.freeze([]);
  const found: string[] = [];
  for (const m of name.matchAll(_NAMED_MONTH_DAY)) {
    const month = requireMonthNumber(String(m[1]));
    const iso = calendarIsoDate(year, month, Number(m[2]));
    if (iso !== null && !found.includes(iso)) found.push(iso);
  }
  return Object.freeze(found);
}

const _APPROVAL_DAY: RegExp = /^(\d{4})-\d{2}-\d{2}$/;

export function extractDatesBefore(text: string, approvedOn: string): readonly string[] {
  const day = _APPROVAL_DAY.exec(approvedOn);
  if (day === null) {
    throw new Error(`extractDatesBefore: ${JSON.stringify(approvedOn)} is not a YYYY-MM-DD day`);
  }
  const year = Number(day[1]);
  const found: string[] = [];
  for (const m of text.matchAll(_NAMED_MONTH_DAY)) {
    const month = requireMonthNumber(String(m[1]));
    const sameYear = calendarIsoDate(year, month, Number(m[2]));
    const iso = sameYear !== null && sameYear < approvedOn ? sameYear : calendarIsoDate(year - 1, month, Number(m[2]));
    if (iso !== null && !found.includes(iso)) found.push(iso);
  }
  return Object.freeze(found);
}

interface PlacedDate {

  readonly date: string;

  readonly start: number;

  readonly end: number;
}

function _placedDates(text: string): readonly PlacedDate[] {
  const found: PlacedDate[] = [];
  const place = (iso: string | null, m: RegExpExecArray): void => {
    if (iso !== null) found.push({ date: iso, start: m.index, end: m.index + m[0].length });
  };
  for (const m of text.matchAll(_ISO_DATE)) place(calendarIsoDate(Number(m[1]), Number(m[2]), Number(m[3])), m);
  for (const m of text.matchAll(_NUMERIC_MDY)) {
    place(calendarIsoDate(fullYear(String(m[3])), Number(m[1]), Number(m[2])), m);
  }
  for (const m of text.matchAll(_COMPACT_MDY)) place(calendarIsoDate(Number(m[3]), Number(m[1]), Number(m[2])), m);
  for (const m of text.matchAll(_NAMED_MONTH)) {
    place(calendarIsoDate(Number(m[3]), requireMonthNumber(String(m[1])), Number(m[2])), m);
  }
  return found.sort((a, b) => a.start - b.start);
}

export function textAfterDate(text: string, date: string): string | null {
  const last = _placedDates(text)
    .filter((placed) => placed.date === date)
    .at(-1);
  return last === undefined ? null : text.slice(last.end);
}

const _CONNECTOR: RegExp = /^[\s,;&]*(?:and|or)?[\s,]*$/i;

const _WEEKDAY_BEFORE: RegExp = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\s*,?\s*$/i;

const _INTRODUCES_DATE: RegExp = /\b(?:on|of)\s*$/i;

export function datesNamingSession(text: string, session: MeetingType): readonly string[] | null {
  const dates: string[] = [];
  let from = 0;
  let previous: ReadonlySet<MeetingType> = new Set();
  for (const { date, start, end } of _placedDates(text)) {
    const phrase = text.slice(from, start);
    from = end;
    const named = meetingTypesNamed(phrase);
    if (named.size > 0 && !_INTRODUCES_DATE.test(phrase.replace(_WEEKDAY_BEFORE, ""))) return null;
    const sessions = named.size === 0 && _CONNECTOR.test(phrase) ? previous : named;
    if (sessions.has(session) && !dates.includes(date)) dates.push(date);
    previous = sessions;
  }
  return meetingTypesNamed(text.slice(from)).size > 0 ? null : Object.freeze(dates);
}
