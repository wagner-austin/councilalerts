import type { Cheerio, CheerioAPI } from "cheerio";
import { isTag } from "domhandler";
import type { AnyNode, Element } from "domhandler";

import { OPEN_DOWNLOAD_ACCESS, normalizeGranicusUrl } from "@councilalerts/civic-sources";
import { isMeetingDocumentUrl } from "../meeting-document-url.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import { cleanText } from "../html-dom.js";
import {
  ACTION_PATTERN,
  GRANICUS_ATTACHMENT_URL,
  NUMBERING_PREFIX,
} from "./constants.js";
import { stripWindowsMediaPlayerSuffix } from "./pure-helpers.js";
import type { ParsedAttachment } from "@councilalerts/civic-sources";
import { requireMatchGroup, requireString } from "@councilalerts/shared";
import { cappedTitle, collapseWhitespace } from "../printed-text.js";

export function findParentRow(node: Element): Element | null {
  let current = node.parent;
  while (current !== null) {
    if (isTag(current) && current.name === "tr") {
      return current;
    }
    current = current.parent;
  }
  return null;
}

export function extractActionFromCell(
  $: CheerioAPI,
  cell: Element,
): string | null {
  const fullText = cleanText($(cell));
  const actionIdx = fullText.indexOf("ACTION:");
  if (actionIdx < 0) {
    return null;
  }
  let afterAction = fullText.slice(actionIdx + "ACTION:".length).trim();
  if (afterAction.startsWith("-")) {
    afterAction = afterAction.slice(1).trim();
  }
  afterAction = afterAction.replace(NUMBERING_PREFIX, "");
  const match = ACTION_PATTERN.exec(afterAction);
  if (match === null) {
    return null;
  }
  return requireMatchGroup(match, 1);
}

export function extractTitleFromCell(
  $: CheerioAPI,
  cell: Element,
): string {
  const fullText = cleanText($(cell));
  const actionIdx = fullText.indexOf("ACTION:");
  const titleText = actionIdx >= 0 ? fullText.slice(0, actionIdx).trim() : fullText;
  return cappedTitle(collapseWhitespace(titleText));
}

export function blockquoteDepth($: CheerioAPI, node: Element): number {
  return $(node).parents("blockquote").length;
}

export function collectAttachmentsFromBlockquote(
  $: CheerioAPI,
  numberCell: Element,
  baseUrl: string,
): readonly ParsedAttachment[] {
  const table = $(numberCell).closest("table");
  const head = table.get(0);
  if (head === undefined) {
    return Object.freeze([]);
  }
  const result: ParsedAttachment[] = [];
  let sibling = head.nextSibling;
  while (sibling !== null) {
    if (isTag(sibling)) {
      if (sibling.name === "table") {
        break;
      }
      $(sibling).find("a").each((_idx, link) => {
        const href = $(link).attr("href");
        if (typeof href !== "string") {
          return;
        }
        const document = agendaDocumentsOf([{ href, text: $(link).text().trim() }], baseUrl)[0];
        if (document !== undefined) {
          result.push(document);
        }
      });
    }
    sibling = sibling.nextSibling;
  }
  return Object.freeze(result);
}

export function listAgendaDocuments(
  $: CheerioAPI,
  baseUrl: string,
): readonly ParsedAttachment[] {
  return agendaDocumentsOf(
    $("a[href]")
      .toArray()
      .map((link) => ({
        href: requireString($(link).attr("href"), "agenda link href"),
        text: $(link).text().trim(),
      })),
    baseUrl,
  );
}

export function agendaDocumentsOf(
  links: readonly { readonly href: string; readonly text: string }[],
  baseUrl: string,
): readonly ParsedAttachment[] {
  const byUrl = new Map<string, ParsedAttachment>();
  for (const link of links) {
    const document = buildMetaViewerAttachment(link.href, link.text, baseUrl);
    const isDocument =
      link.href.includes("MetaViewer") ||
      GRANICUS_ATTACHMENT_URL.test(document.url) ||
      isMeetingDocumentUrl(document.url);
    if (isDocument && !byUrl.has(document.url)) {
      byUrl.set(document.url, document);
    }
  }
  return Object.freeze([...byUrl.values()]);
}

export function buildMetaViewerAttachment(
  href: string,
  linkText: string,
  baseUrl: string,
): ParsedAttachment {
  const normalized = normalizeGranicusUrl(href, baseUrl);
  const title = linkText.length > 0 ? linkText : "Staff Report";
  return PLATFORM_POLICY.attachment({
    url: normalized,
    title,
    classificationUrl: normalized,
    pages: null,

    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

export function findMinutesUrl(
  $: CheerioAPI,
  row: Element | null,
  baseUrl: string,
): string | null {
  if (row === null) {
    return null;
  }
  const anchors = $(row)
    .find('a[href*="MinutesViewer"]')
    .toArray()
    .map((element) => ({
      href: requireString($(element).attr("href"), "MinutesViewer anchor href"),
      label: cleanText($(element)),
    }))
    .filter((candidate) => !NON_MINUTES_ANCHOR_LABEL.test(candidate.label));
  const anchor =
    anchors.find((candidate) => MINUTES_OPTION_LABEL.test(candidate.label)) ??
    anchors.find((candidate) => MINUTES_ANCHOR_LABEL.test(candidate.label)) ??
    anchors[0];
  return anchor === undefined
    ? documentOptionUrl($, row, "MinutesViewer", MINUTES_OPTION_LABEL, baseUrl)
    : normalizeGranicusUrl(anchor.href, baseUrl);
}

const MINUTES_OPTION_LABEL: RegExp = /^minutes$/i;

const NON_MINUTES_ANCHOR_LABEL: RegExp =
  /\bagenda\b|^action$|^(?:meeting\s+)?(?:recap|summary)$|\b(?:cancellation|adjournment)\s+notice\b|^(?:audio\s+files?|presentation)$/i;

const MINUTES_ANCHOR_LABEL: RegExp = /\b(?:minutes?|mintes|mintues|minuets|minutrd)\b/i;

const ANY_OPTION_LABEL: RegExp = /^/;

export function findAgendaOptionUrl(
  $: CheerioAPI,
  row: Element,
  baseUrl: string,
): string | null {
  return documentOptionUrl($, row, "AgendaViewer", ANY_OPTION_LABEL, baseUrl);
}

function documentOptionUrl(
  $: CheerioAPI,
  row: Element,
  viewer: string,
  label: RegExp,
  baseUrl: string,
): string | null {
  const option = $(row)
    .find(`select[name="multiDocSelect"] option[value*="${viewer}"]`)
    .filter((_idx, element) => label.test($(element).text().trim()))
    .first()
    .attr("value");
  return option === undefined ? null : normalizeGranicusUrl(option, baseUrl);
}

export function extractMeetingName(
  $: CheerioAPI,
  row: AnyNode | null,
): string {
  if (row === null) {
    return "";
  }
  const taggedCell = $(row).find('td[headers~="Name"]').first();
  const nameCell =
    taggedCell.length > 0 ? taggedCell : cellUnderNameHeading($, row);
  if (nameCell.length === 0) {
    return "";
  }

  const shown = nameCell.clone();
  shown.find(".visuallyHidden").remove();
  return stripWindowsMediaPlayerSuffix(cleanText(shown));
}

function cellUnderNameHeading($: CheerioAPI, row: AnyNode): Cheerio<Element> {
  const column = $(row)
    .closest("table")
    .children("thead")
    .children("tr")
    .children("th")
    .toArray()
    .findIndex((heading) => cleanText($(heading)) === "Name");
  const cells = $(row).children("td");
  return column < 0 ? cells.slice(0, 0) : cells.eq(column);
}
