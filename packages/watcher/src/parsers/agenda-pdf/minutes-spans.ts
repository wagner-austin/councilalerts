import { type OpenPdf, requireMatchGroup, requireString, MONTH_NAMES } from "@councilalerts/shared";
import { extractIsoDates, requirePageSpan } from "@councilalerts/civic-sources";
import type { PageSpan } from "@councilalerts/civic-sources";

import { buildPageLines } from "./lines.js";

const MINUTES_HEADING_LINES = 16;

const MINUTES_DATE_LINES = 12;

const MINUTES_WORD = /\bminutes\b/i;

const NAMED_DAY = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/gi;

const WEEKDAY = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/gi;

const LOWER_CASE = /[a-z]/;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface MeetingMinutesSpan {

  readonly date: string;

  readonly pages: PageSpan;
}

export interface MinutesSplit {

  readonly cover: PageSpan | null;

  readonly meetings: readonly MeetingMinutesSpan[];
}

function headedDays(line: string): readonly string[] {
  const rest = line.replace(NAMED_DAY, "").replace(WEEKDAY, "");
  return LOWER_CASE.test(rest) || MINUTES_WORD.test(line) ? [] : extractIsoDates(line);
}

function minutesDayOpened(lines: readonly string[], dates: ReadonlySet<string>): string | null {
  if (!lines.slice(0, MINUTES_HEADING_LINES).some((line) => MINUTES_WORD.test(line))) {
    return null;
  }
  const named = [...new Set(lines.slice(0, MINUTES_DATE_LINES).flatMap(headedDays))].filter((date) => dates.has(date));
  return named.length === 1 ? requireString(named[0], "the day a minutes page opens") : null;
}

export async function splitMinutesByMeeting(
  pdf: OpenPdf,
  span: PageSpan,
  dates: readonly string[],
): Promise<MinutesSplit | null> {
  const wanted = new Set(dates);
  if (wanted.size < 2) {
    return null;
  }
  const opened: (readonly [string, number])[] = [];
  for (let page = span.first; page <= span.last; page += 1) {
    const lines = buildPageLines(await pdf.readPage(page)).map((line) => line.text);
    const day = minutesDayOpened(lines, wanted);
    if (day !== null) {
      opened.push([day, page]);
    }
  }

  const opens = new Map([...opened].reverse());
  if (opens.size !== wanted.size) {
    return null;
  }
  const starts = [...opens].sort((a, b) => a[1] - b[1]);
  const meetings = starts.map(([date, first], index) => {
    const next = starts[index + 1];
    const last = next === undefined ? span.last : next[1] - 1;
    return Object.freeze({ date, pages: requirePageSpan(first, last, `the minutes of ${date}`) });
  });
  const firstMinutes = Math.min(...opens.values());
  return Object.freeze({
    cover: firstMinutes > span.first ? requirePageSpan(span.first, firstMinutes - 1, "the minutes' cover") : null,
    meetings: Object.freeze(meetings),
  });
}

export function meetingMinutesTitle(date: string): string {
  const match = ISO_DAY.exec(date);
  if (match === null) {
    throw new Error(`meetingMinutesTitle: ${JSON.stringify(date)} is not a YYYY-MM-DD day`);
  }
  const monthName = requireString(MONTH_NAMES[Number(requireMatchGroup(match, 2)) - 1], `the month of ${date}`);
  return `Minutes - ${monthName} ${String(Number(requireMatchGroup(match, 3)))}, ${requireMatchGroup(match, 1)}`;
}

const OPENS_ON_MINUTES = /^\s*(?:DRAFT\s+)?MINUTES\b/i;

const MINUTES_HEADING_PAST_SEAL = /^\s*(?:\S+\s+){1,4}MINUTES\s+OF\s+THE\b/;

export function opensOnMinutes(text: string): boolean {
  return OPENS_ON_MINUTES.test(text) || MINUTES_HEADING_PAST_SEAL.test(text);
}

const OPENS_ON_MINUTES_HEADING = /^\s*(?:DRAFT\s+)?MINUTES\s+OF\s+THE\b/i;

export function opensOnMinutesHeading(text: string): boolean {
  return OPENS_ON_MINUTES_HEADING.test(text) || MINUTES_HEADING_PAST_SEAL.test(text);
}

const MINUTES_OPENING_CHARS = 400;

const WEEKDAY_DAY =
  /\b(mon|tues|wednes|thurs|fri|satur|sun)day\s*,?\s*((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})\b/gi;

const WEEKDAY_STEMS: readonly string[] = ["sun", "mon", "tues", "wednes", "thurs", "fri", "satur"];

function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

function differInOnePart(a: string, b: string): boolean {
  const [ay, am, ad] = a.split("-");
  const [by, bm, bd] = b.split("-");
  return ad === bd && (ay === by) !== (am === bm);
}

function misprintedDay(opening: string, days: ReadonlySet<string>): string | null {
  const meant = new Set(
    [...opening.matchAll(WEEKDAY_DAY)].flatMap((match) => {
      const weekday = WEEKDAY_STEMS.indexOf(requireMatchGroup(match, 1).toLowerCase());
      return extractIsoDates(requireMatchGroup(match, 2))
        .filter((printed) => weekdayOf(printed) !== weekday)
        .flatMap((printed) => [...days].filter((day) => weekdayOf(day) === weekday && differInOnePart(printed, day)));
    }),
  );
  const [only] = meant;
  return meant.size === 1 && only !== undefined ? only : null;
}

export function minutesOpenedOn(text: string, days: ReadonlySet<string>): string | null {
  if (!opensOnMinutes(text)) {
    return null;
  }
  const opening = text.slice(0, MINUTES_OPENING_CHARS);
  const named = [...new Set(extractIsoDates(opening))].filter((day) => days.has(day));
  if (named.length === 0) {
    return misprintedDay(opening, days);
  }
  return named.length === 1 ? requireString(named[0], "the day a minutes page opens") : null;
}

const MINUTES_SESSION_SENTENCE = /^([^.]{0,200}?)\bmet\s+in\b[^.]{0,60}\b(?:session|meeting|workshop)\b/i;

export function minutesSessionOpenedOn(text: string, days: ReadonlySet<string>): string | null {
  const sentence = MINUTES_SESSION_SENTENCE.exec(text);
  if (sentence === null) {
    return null;
  }
  const named = [...new Set(extractIsoDates(requireMatchGroup(sentence, 1)))].filter((day) => days.has(day));
  const [only] = named;
  return named.length === 1 && only !== undefined ? only : null;
}

const MINUTES_ATTESTATION = /\bATTEST(?:ED)?\s*:[\s\S]{0,200}\bClerk/i;

export function closesMinutes(text: string): boolean {
  return MINUTES_ATTESTATION.test(text);
}
