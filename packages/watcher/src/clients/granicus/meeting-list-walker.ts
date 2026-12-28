import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import type { MeetingType } from "@councilalerts/civic-sources";
import {
  buildClipPlayerUrl,
  normalizeGranicusUrl,
} from "@councilalerts/civic-sources";
import { cleanText, loadHtml } from "../html-dom.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import { CLIP_ID_PATTERN, EVENT_ID_PATTERN, GRANICUS_PLACEHOLDER_EVENT_ID } from "./constants.js";
import {
  extractRegexGroup,
  parseDate,
  parseEventCellStartTime,
  parseNamedDate,
  parseNamedStartTime,
  parsePostedDate,
  truncateMeetingName,
} from "./pure-helpers.js";
import { extractMeetingName, findAgendaOptionUrl, findMinutesUrl, findParentRow } from "./dom-helpers.js";

export interface MeetingListEntry {
  readonly date: string;

  readonly startTime: string | null;
  readonly meetingType: MeetingType;
  readonly name: string;
  readonly agendaUrl: string | null;
  readonly minutesUrl: string | null;
  readonly videoUrl: string | null;
  readonly eventId: string | null;
  readonly clipId: string | null;

  readonly recordingMinutes: number | null;

  readonly postedOn: string | null;
}

const DURATION_PATTERN: RegExp = /(\d+)h\s*(\d+)m/;

const DATE_CELL_SELECTOR: string = 'td[headers^="Date"], td[headers^="EventDate"]';

function recordingMinutesOf($: CheerioAPI, row: Element): number | null {
  const match = DURATION_PATTERN.exec(cleanText($(row).find('td[headers^="Duration"]').first()));
  return match === null ? null : Number(match[1]) * 60 + Number(match[2]);
}

function postedOnOf($: CheerioAPI, row: Element): string | null {
  return parsePostedDate(cleanText($(row).find('td[headers^="Date"]').first()));
}

function rowDateOf($: CheerioAPI, row: Element, fullName: string): string | null {
  return parseNamedDate(fullName) ?? parseDate(cleanText($(row))) ?? postedOnOf($, row);
}

interface ListingRow {
  readonly fullName: string;
  readonly date: string;
  readonly dateCell: string;
  readonly minutesUrl: string | null;
  readonly recordingMinutes: number | null;
  readonly postedOn: string | null;
}

function readRow($: CheerioAPI, row: Element, baseUrl: string): ListingRow | null {
  const fullName = extractMeetingName($, row);
  const date = rowDateOf($, row, fullName);
  if (date === null) {
    return null;
  }
  return Object.freeze({
    fullName,
    date,
    dateCell: cleanText($(row).find(DATE_CELL_SELECTOR).first()),
    minutesUrl: findMinutesUrl($, row, baseUrl),
    recordingMinutes: recordingMinutesOf($, row),
    postedOn: postedOnOf($, row),
  });
}

export function extractMeetingsFromHtml(
  html: string,
  viewId: number,
  baseUrl: string,
  granicusSubdomain: string,
  meetingType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): readonly MeetingListEntry[] {
  const $ = loadHtml(html);
  const meetings: MeetingListEntry[] = [];
  const seenEventIds = new Set<string>();

  const videoRowsConsidered = new Set<Element>();

  const rowsRead = new Map<Element, ListingRow | null>();
  const readOnce = (row: Element): ListingRow | null => {
    const known = rowsRead.get(row);
    if (known !== undefined) {
      return known;
    }
    const read = readRow($, row, baseUrl);
    rowsRead.set(row, read);
    return read;
  };

  $("a").each((_idx, link) => {
    const href = $(link).attr("href");
    if (typeof href !== "string" || !href.includes("AgendaViewer")) {
      walkVideoOnlyCandidate(
        $,
        link,
        href,
        viewId,
        baseUrl,
        granicusSubdomain,
        videoRowsConsidered,
        meetings,
        meetingType,
      );
      return;
    }
    const agendaUrl = normalizeGranicusUrl(href, baseUrl);
    const eventId = eventIdOf(agendaUrl);
    const clipId = extractRegexGroup(CLIP_ID_PATTERN, agendaUrl);

    if (eventId !== null && seenEventIds.has(eventId)) {
      return;
    }
    if (eventId !== null) {
      seenEventIds.add(eventId);
    }

    const row = findParentRow(link);
    if (row === null) {
      return;
    }
    const listed = readOnce(row);
    if (listed === null) {
      return;
    }
    const { fullName, date, dateCell, minutesUrl, recordingMinutes, postedOn } = listed;

    const videoUrl = buildClipPlayerUrl(clipId, viewId, granicusSubdomain);
    const startTime =
      clipId === null
        ? parseEventCellStartTime(
          dateCell,
          `Granicus event(${eventId ?? fullName}).Date`,
        )
        : parseNamedStartTime(fullName, `Granicus clip(${clipId}).Name`);

    meetings.push(
      Object.freeze({
        date,
        startTime,

        meetingType: meetingType({
          name: fullName,
          declared: null,
          cancelled: false,
          printedNotice: null,
          comment: null,
          fileSuffix: null,
          bodyLabel: null,
          bodyName: null,
        }),
        name: truncateMeetingName(fullName),
        agendaUrl,
        minutesUrl,
        videoUrl,
        eventId,
        clipId,
        recordingMinutes,
        postedOn,
      }),
    );
  });
  return Object.freeze(meetings);
}

function walkVideoOnlyCandidate(
  $: CheerioAPI,
  link: Element,
  href: string | undefined,
  viewId: number,
  baseUrl: string,
  granicusSubdomain: string,
  videoRowsConsidered: Set<Element>,
  meetings: MeetingListEntry[],
  meetingType: PlatformPolicy["meetingType"],
): void {
  const onclick = $(link).attr("onclick");
  const clipFromHref =
    typeof href === "string" ? extractRegexGroup(CLIP_ID_PATTERN, href) : null;
  const clipId =
    clipFromHref !== null
      ? clipFromHref
      : typeof onclick === "string"
        ? extractRegexGroup(CLIP_ID_PATTERN, onclick)
        : null;
  if (clipId === null) {
    return;
  }
  const row = findParentRow(link);
  if (row === null) {
    return;
  }
  if (videoRowsConsidered.has(row)) {
    return;
  }
  videoRowsConsidered.add(row);
  if ($(row).find('a[href*="AgendaViewer"]').length > 0) {
    return;
  }
  const listed = readRow($, row, baseUrl);
  if (listed === null) {
    return;
  }
  const { fullName, date, minutesUrl, recordingMinutes, postedOn } = listed;
  const agendaUrl = findAgendaOptionUrl($, row, baseUrl);

  const videoUrl = buildClipPlayerUrl(clipId, viewId, granicusSubdomain);

  meetings.push(
    Object.freeze({
      date,
      startTime: parseNamedStartTime(fullName, `Granicus clip(${clipId}).Name`),
      meetingType: meetingType({
        name: fullName,
        declared: null,
        cancelled: false,
        printedNotice: null,
        comment: null,
        fileSuffix: null,
        bodyLabel: null,
        bodyName: null,
      }),
      name: truncateMeetingName(fullName),
      agendaUrl,
      minutesUrl,
      videoUrl,
      eventId: agendaUrl === null ? null : eventIdOf(agendaUrl),
      clipId,
      recordingMinutes,
      postedOn,
    }),
  );
}

function eventIdOf(agendaUrl: string): string | null {
  const eventId = extractRegexGroup(EVENT_ID_PATTERN, agendaUrl);
  return eventId === GRANICUS_PLACEHOLDER_EVENT_ID ? null : eventId;
}
