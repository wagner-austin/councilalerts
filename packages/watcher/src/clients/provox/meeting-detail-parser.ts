import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";

import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { requireMatchGroup, requireString } from "@councilalerts/shared";

import {
  AGENDA_ITEM_ID_HREF_REGEX,
  ARCHIVED_MEETING_HEADER,
  CANCELLED_INFO_LINE,
  MEETING_NAME_MAX_LENGTH,
} from "./constants.js";
import { normaliseUrl, truncate } from "./pure-helpers.js";
import { loadHtml, cleanText } from "../html-dom.js";
import { TITLE_MAX_LENGTH } from "../printed-text.js";

export interface ProvoxFile {

  readonly name: string;

  readonly url: string;
}

export interface ProvoxDetailItem extends ParsedAgendaItem {

  readonly agendaItemId: string | null;
}

export interface MeetingDetailFields {
  readonly name: string;

  readonly cancelled: boolean;

  readonly comment: string | null;
  readonly agendaUrl: string | null;
  readonly minutesUrl: string | null;

  readonly mediaUrl: string | null;

  readonly meetingFiles: readonly ProvoxFile[];

  readonly unlinkedMeetingFiles: readonly string[];

  readonly itemsInPdfOnly: boolean;
  readonly agendaItems: readonly ProvoxDetailItem[];
}

const TOPIC_NUMBER = /^(\d+)\.\s*(.*)$/;

export function extractMeetingName($: CheerioAPI): string {
  const h4 = $("div.info > h4").first();
  if (h4.length === 0) return "";
  return truncate(cleanText(h4), MEETING_NAME_MAX_LENGTH);
}

export function extractCancelled($: CheerioAPI): boolean {
  return $("div.info > p")
    .toArray()
    .some((paragraph) => cleanText($(paragraph)) === CANCELLED_INFO_LINE);
}

export function extractMeetingComment($: CheerioAPI): string | null {
  const lines = $("div.info > p#meetingtime")
    .nextAll("p")
    .toArray()
    .map((paragraph) => cleanText($(paragraph)))
    .filter((line) => line.length > 0 && line !== CANCELLED_INFO_LINE);
  return lines.length > 0 ? lines.join("\n") : null;
}

export function extractAgendaUrl($: CheerioAPI): string | null {
  const link = $('div.filebox a[aria-label="Agenda"]').first();
  if (link.length === 0) return null;
  const href = link.attr("href");
  if (href === undefined || href.trim().length === 0) return null;
  return normaliseUrl(href);
}

export function extractMinutesUrl($: CheerioAPI): string | null {
  const link = $('div.filebox a[aria-label="Minutes"]').first();
  if (link.length === 0) return null;
  const href = link.attr("href");
  if (href === undefined || href.trim().length === 0) return null;
  return normaliseUrl(href);
}

export function extractMediaUrl($: CheerioAPI): string | null {
  const link = $('div.filebox a[aria-label="Link to Media"]').first();
  if (link.length === 0) return null;
  const href = link.attr("href");
  if (href === undefined || href.trim().length === 0) return null;
  return normaliseUrl(href);
}

export interface ProvoxFileRows {

  readonly files: readonly ProvoxFile[];

  readonly unlinked: readonly string[];
}

export function extractFileRows($: CheerioAPI, root: Cheerio<AnyNode>): ProvoxFileRows {
  const files: ProvoxFile[] = [];
  const unlinked: string[] = [];
  for (const row of root.find("tr.singleattachment").toArray()) {
    const name = cleanText($(row).find("td").first());
    const href = $(row).find("a[href]").first().attr("href");
    if (href === undefined || href.trim().length === 0) {
      unlinked.push(name);
    } else {
      files.push(Object.freeze({ name, url: normaliseUrl(href) }));
    }
  }
  return Object.freeze({ files: Object.freeze(files), unlinked: Object.freeze(unlinked) });
}

export function extractMeetingFiles($: CheerioAPI): ProvoxFileRows {
  return extractFileRows($, $("#content div.attachments").first());
}

export function extractItemsInPdfOnly($: CheerioAPI): boolean {
  return $("#agenda > div.topic")
    .toArray()
    .every((topic) => topicHeader($, topic) === ARCHIVED_MEETING_HEADER);
}

function topicHeader($: CheerioAPI, topic: AnyNode): string {
  return cleanText($(topic).find("> div.header > strong").first());
}

function readMeetingItem($: CheerioAPI, row: AnyNode, section: string | null): readonly ProvoxDetailItem[] {
  const numberCell = $(row).find("> div.agendanumber").first();
  if (numberCell.length === 0) return [];
  const number = cleanText(numberCell);
  if (number.length === 0) return [];

  const description = truncate(cleanText($(row).children("div").eq(1)), TITLE_MAX_LENGTH);
  const pageHref = $(row)
    .find("a[href]")
    .toArray()
    .map((anchor) => requireString($(anchor).attr("href"), "agenda item link href"))
    .find((href) => AGENDA_ITEM_ID_HREF_REGEX.test(href));
  const pageMatch = pageHref === undefined ? null : AGENDA_ITEM_ID_HREF_REGEX.exec(pageHref);
  return [
    Object.freeze({
      number,
      title: description,
      section,
      action: null,
      description: description.length > 0 ? description : null,
      attachments: [],
      agendaItemId: pageMatch === null ? null : requireMatchGroup(pageMatch, 1),
    }),
  ];
}

export function extractAgendaItems($: CheerioAPI): readonly ProvoxDetailItem[] {
  const items: ProvoxDetailItem[] = [];
  $("#agenda > div.topic").each((_index, topic) => {
    const header = topicHeader($, topic);
    if (header === ARCHIVED_MEETING_HEADER) return;
    const numbered = TOPIC_NUMBER.exec(header);
    const name = numbered === null ? header : requireMatchGroup(numbered, 2);
    const read = $(topic)
      .find("> div.meetingitem")
      .toArray()
      .flatMap((row) => readMeetingItem($, row, name.length > 0 ? name : null));
    if (read.length > 0) {
      items.push(...read);
      return;
    }
    if (name.length === 0) return;
    items.push(
      Object.freeze({
        number: numbered === null ? "" : requireMatchGroup(numbered, 1),
        title: name,
        section: null,
        action: null,
        description: null,
        attachments: [],
        agendaItemId: null,
      }),
    );
  });
  return Object.freeze(items);
}

export function parseMeetingDetail(html: string): MeetingDetailFields {
  const $ = loadHtml(html);
  const meetingFiles = extractMeetingFiles($);
  return Object.freeze({
    name: extractMeetingName($),
    cancelled: extractCancelled($),
    comment: extractMeetingComment($),
    agendaUrl: extractAgendaUrl($),
    minutesUrl: extractMinutesUrl($),
    mediaUrl: extractMediaUrl($),
    meetingFiles: meetingFiles.files,
    unlinkedMeetingFiles: meetingFiles.unlinked,
    itemsInPdfOnly: extractItemsInPdfOnly($),
    agendaItems: extractAgendaItems($),
  });
}
