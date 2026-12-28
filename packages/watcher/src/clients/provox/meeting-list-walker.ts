import { requireString, joinIsoDate } from "@councilalerts/shared";

import { MEETING_ID_HREF_REGEX, US_DATE_REGEX } from "./constants.js";
import { loadHtml, cleanText } from "../html-dom.js";

export interface MeetingListEntry {
  readonly meetingId: string;
  readonly date: string;
  readonly time: string;
  readonly organizationName: string;
  readonly category: string;
}

export function extractMeetingsFromHtml(
  html: string,
): readonly MeetingListEntry[] {
  const $ = loadHtml(html);
  const seen = new Set<string>();
  const entries: MeetingListEntry[] = [];

  $("tr").each((_index, row) => {
    const cells = $(row).find("> td");
    if (cells.length < 5) return;

    const detailsLink = $(row).find('a[href*="/meeting/details/"], a[href*="/meeting/Details/"]').first();
    if (detailsLink.length === 0) return;

    const href = requireString(detailsLink.attr("href"), "details href");
    const idMatch = MEETING_ID_HREF_REGEX.exec(href);
    if (idMatch === null) return;
    const meetingId = requireString(idMatch[1], "meetingId");
    if (seen.has(meetingId)) return;

    const tdSelection = $(row).find("> td");
    const category = cleanText(tdSelection.eq(0));
    const dateRaw = cleanText(tdSelection.eq(2));
    const time = cleanText(tdSelection.eq(3));
    const organizationName = cleanText(tdSelection.eq(4));

    const dateMatch = US_DATE_REGEX.exec(dateRaw);
    if (dateMatch === null) return;
    const date = joinIsoDate(
      requireString(dateMatch[3], "date.year"),
      requireString(dateMatch[1], "date.month"),
      requireString(dateMatch[2], "date.day"),
    );

    seen.add(meetingId);
    entries.push(
      Object.freeze({
        meetingId,
        date,
        time,
        organizationName,
        category,
      }),
    );
  });

  return Object.freeze(entries);
}

export function filterEntriesByBody(
  entries: readonly MeetingListEntry[],
  body: string,
): readonly MeetingListEntry[] {
  const needle = body.toLowerCase();
  return Object.freeze(
    entries.filter((e) => e.organizationName.toLowerCase().includes(needle)),
  );
}
