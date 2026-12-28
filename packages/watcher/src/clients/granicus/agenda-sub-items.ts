import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import {
  blockquoteDepth,
  collectAttachmentsFromBlockquote,
  extractActionFromCell,
  extractTitleFromCell,
} from "./dom-helpers.js";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";

export const SUB_ITEM_NUMBER = /^(\d+)\.(?:[a-z]|\d+)\.?$/i;

export const LETTERED_ITEM_NUMBER = /^[a-z]\.$/;

const SECTION_LETTER_NUMBER = /^[A-Z]\.$/;

const SECTION_TITLE_HEAD = /^[^(:]*[^(:\s]/;

export function subItemSection(title: string): string {
  return SECTION_TITLE_HEAD.exec(title)?.[0] ?? title;
}

export function isSectionRow($: CheerioAPI, cell: Element, topLevelDepth: number): boolean {
  return SECTION_LETTER_NUMBER.test($(cell).text().trim()) && blockquoteDepth($, cell) < topLevelDepth;
}

export function cellTitleAfter($: CheerioAPI, cell: Element): string {
  const titleCell = $(cell).nextAll("td").first()[0];
  return titleCell === undefined ? "" : extractTitleFromCell($, titleCell);
}

export function subItem($: CheerioAPI, marker: Element, number: string, section: string, baseUrl: string): ParsedAgendaItem | null {
  const titleCellEl = $(marker).nextAll("td").first()[0];
  if (titleCellEl === undefined) {
    return null;
  }
  const title = extractTitleFromCell($, titleCellEl);
  if (title.length === 0) {
    return null;
  }
  return Object.freeze({
    number,
    title,
    section,
    action: extractActionFromCell($, titleCellEl),
    description: null,
    attachments: collectAttachmentsFromBlockquote($, marker, baseUrl),
  });
}
