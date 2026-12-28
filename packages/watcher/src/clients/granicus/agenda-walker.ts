import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { BLOCKQUOTE_ITEM_PATTERN, ITEM_NUMBER_PATTERN } from "./constants.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import { normalizeGranicusUrl, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { loadHtml, cleanText } from "../html-dom.js";
import { readPrintedSitting } from "../../parsers/agenda-pdf/printed-notice.js";
import {
  blockquoteDepth,
  collectAttachmentsFromBlockquote,
  extractActionFromCell,
  extractTitleFromCell,
  listAgendaDocuments,
} from "./dom-helpers.js";
import type {
  MeetingType,
  ParsedAgendaItem,
  ParsedAttachment,
} from "@councilalerts/civic-sources";
import { htmlToVisibleLines, requireMatchGroup, requireString } from "@councilalerts/shared";

import {
  AGENDA_BUILDER_MARKER_SELECTOR,
  extractItemsBuilderFormat,
} from "./agenda-builder-reader.js";
import {
  ROW_NUMBER_CELL_SELECTOR,
  extractItemsRowFormat,
} from "./agenda-row-walker.js";
import { collectSectionLevelItems, isStrongAloneInCell, isStrongOutsideCell } from "./section-level-items.js";
import {
  cellTitleAfter,
  isSectionRow,
  LETTERED_ITEM_NUMBER,
  SUB_ITEM_NUMBER,
  subItem,
  subItemSection,
} from "./agenda-sub-items.js";
import {
  OUTLINE_NUMBER_CELL_SELECTOR,
  extractItemsOutlineFormat,
} from "./agenda-outline-walker.js";
import { cappedTitle, collapseWhitespace } from "../printed-text.js";

export function extractItemsFromHtml(
  html: string,
  baseUrl: string,
): readonly ParsedAgendaItem[] {
  const $ = loadHtml(html);
  if ($("td.numberspace").length > 0) {
    return extractItemsTableFormat($, baseUrl);
  }
  if ($(ROW_NUMBER_CELL_SELECTOR).length > 0) {
    return extractItemsRowFormat($, baseUrl);
  }
  if ($(AGENDA_BUILDER_MARKER_SELECTOR).length > 0) {
    return extractItemsBuilderFormat($, baseUrl);
  }
  if ($(OUTLINE_NUMBER_CELL_SELECTOR).length > 0) {
    return extractItemsOutlineFormat($, baseUrl);
  }
  return extractItemsBlockquoteFormat($, baseUrl);
}

export interface AgendaPage {

  readonly items: readonly ParsedAgendaItem[];

  readonly documents: readonly ParsedAttachment[];

  readonly sitting: MeetingType | null;
}

export function readAgendaPage(html: string, baseUrl: string): AgendaPage {
  return Object.freeze({
    items: extractItemsFromHtml(html, baseUrl),
    documents: listAgendaDocuments(loadHtml(html), baseUrl),
    sitting: readPrintedSitting(htmlToVisibleLines(html)),
  });
}

function resolveTopLevelDepth(
  $: CheerioAPI,
  cells: readonly Element[],
): number | null {
  let min: number | null = null;
  for (const cell of cells) {
    if (ITEM_NUMBER_PATTERN.exec($(cell).text().trim()) === null) {
      continue;
    }
    const depth = blockquoteDepth($, cell);
    if (min === null || depth < min) {
      min = depth;
    }
  }
  return min;
}

function sectionOrdinalOf(number: string): string {
  const dot = number.indexOf(".");
  return dot === -1 ? number : number.slice(0, dot);
}

function extractItemsTableFormat(
  $: CheerioAPI,
  baseUrl: string,
): readonly ParsedAgendaItem[] {
  const results: ParsedAgendaItem[] = [];
  const topLevelDepth = resolveTopLevelDepth(
    $,
    $("td.numberspace").toArray(),
  );
  if (topLevelDepth === null) {
    return Object.freeze(results);
  }

  let pendingHeading: string | null = null;
  let currentSection: string | null = null;
  let currentOrdinal: string | null = null;

  let parent: { readonly number: string; readonly title: string } | null = null;
  const topLevel = new Set<number>();
  let numberedSubItems = 0;
  const subItemDocuments = new Set<string>();

  const markers = $("strong, td.numberspace").toArray();
  for (const marker of markers) {
    if (marker.name === "strong") {
      if ($(marker).closest("td").length > 0) {
        continue;
      }
      const text = cleanText($(marker));
      if (text.length > 0) {
        pendingHeading = text;
      }
      continue;
    }

    const numberText = $(marker).text().trim();
    if (isSectionRow($, marker, topLevelDepth)) {
      const title = cellTitleAfter($, marker);
      if (title.length > 0) {
        pendingHeading = subItemSection(title);
        currentOrdinal = null;
      }
      continue;
    }
    const subMatch = SUB_ITEM_NUMBER.exec(numberText);
    const lettered = LETTERED_ITEM_NUMBER.test(numberText);
    if ((subMatch !== null || lettered) && blockquoteDepth($, marker) > topLevelDepth) {
      const item =
        parent !== null && (subMatch === null || requireMatchGroup(subMatch, 1) === parent.number)
          ? subItem($, marker, numberText, subItemSection(parent.title), baseUrl)
          : null;
      if (item !== null && (subMatch !== null || item.attachments.length > 0)) {
        results.push(item);
        numberedSubItems += subMatch === null ? 0 : 1;
        item.attachments.forEach((attachment) => subItemDocuments.add(attachment.url));
      }
      continue;
    }
    const numMatch = ITEM_NUMBER_PATTERN.exec(numberText);
    if (numMatch === null) {
      continue;
    }
    if (blockquoteDepth($, marker) !== topLevelDepth) {
      continue;
    }
    const number = requireMatchGroup(numMatch, 1);

    const titleCell = $(marker).nextAll("td").first();
    const titleCellEl = titleCell[0];
    if (titleCellEl === undefined) {
      continue;
    }
    const title = extractTitleFromCell($, titleCellEl);
    if (title.length === 0) {
      continue;
    }
    const ordinal = sectionOrdinalOf(number);
    if (ordinal !== currentOrdinal) {
      currentOrdinal = ordinal;
      currentSection = pendingHeading;
    }
    const action = extractActionFromCell($, titleCellEl);
    const attachments = collectAttachmentsFromBlockquote($, marker, baseUrl);

    parent = { number, title };
    topLevel.add(results.length);
    results.push(
      Object.freeze({
        number,
        title,
        section: currentSection,
        action,
        description: null,
        attachments,
      }),
    );
  }

  const items = results.map((item, index) =>
    !topLevel.has(index)
      ? item
      : Object.freeze({
        ...item,
        section: numberedSubItems === 0 ? item.section : null,
        attachments: Object.freeze(item.attachments.filter((attachment) => !subItemDocuments.has(attachment.url))),
      }),
  );

  const isHeading = (strong: Element): boolean => {
    const row = $(strong).closest("tr").children("td.numberspace")[0];
    return isStrongOutsideCell($, strong) || (row !== undefined && isSectionRow($, row, topLevelDepth));
  };
  return Object.freeze([...items, ...collectSectionLevelItems($, baseUrl, items, isHeading)]);
}

function extractItemsBlockquoteFormat(
  $: CheerioAPI,
  baseUrl: string,
): readonly ParsedAgendaItem[] {
  const results: ParsedAgendaItem[] = [];

  const markers = $("blockquote a[href*='MetaViewer.php']").toArray();
  for (const marker of markers) {

    const href = requireString(
      $(marker).attr("href"),
      "blockquote-item anchor href",
    );
    const linkText = $(marker).text().trim();
    const match = BLOCKQUOTE_ITEM_PATTERN.exec(linkText);
    if (match === null) {
      continue;
    }
    const number = requireMatchGroup(match, 1);

    const title = cappedTitle(collapseWhitespace(requireMatchGroup(match, 2)));

    const attachment = PLATFORM_POLICY.attachment({
      url: normalizeGranicusUrl(href, baseUrl),
      title,
      classificationUrl: href,
      pages: null,

      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    });

    results.push(
      Object.freeze({
        number,
        title,

        section: null,
        action: null,
        description: null,
        attachments: Object.freeze([attachment]),
      }),
    );
  }

  const grouped = collectSectionLevelItems(
    $,
    baseUrl,
    results,
    (strong) => isStrongOutsideCell($, strong) || (isStrongAloneInCell($, strong) && blockquoteDepth($, strong) === 0),
  );

  return Object.freeze([
    ...results,
    ...(results.length > 0 ? grouped : grouped.map(unnumberedEntryOf)),
  ]);
}

function unnumberedEntryOf(group: ParsedAgendaItem): ParsedAgendaItem {
  if (group.section === null) {
    return group;
  }
  return Object.freeze({ ...group, number: "", section: null });
}
