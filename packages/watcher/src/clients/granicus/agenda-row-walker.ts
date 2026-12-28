import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { blockquoteDepth, buildMetaViewerAttachment } from "./dom-helpers.js";
import { ITEM_NUMBER_PATTERN } from "./constants.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { requireMatchGroup, requireString } from "@councilalerts/shared";

import { collectSectionLevelItems, isStrongOutsideCell } from "./section-level-items.js";
import { cappedTitle, collapseWhitespace } from "../printed-text.js";

export const ROW_NUMBER_CELL_SELECTOR = "td[width='40']";

const HEADING_EXPLANATION_SEPARATOR = /\s[-–—]\s/;

const OUTLINE_LABEL = /^([IVXLC]+|[A-Z])[.)]$/;

interface RowLevel {
  readonly depth: number;
  readonly numbered: boolean;
}

interface ItemDraft {
  readonly number: string;
  readonly title: string;
  readonly section: string | null;
  readonly description: string | null;
  readonly attachments: ParsedAttachment[];
}

function cellLines($: CheerioAPI, cell: Element): readonly string[] {
  return $(cell)
    .text()
    .split("\n")
    .map(collapseWhitespace)
    .filter((line) => line.length > 0);
}

function headingOf(lines: readonly string[]): string | null {
  const first = lines[0];
  if (first === undefined) {
    return null;
  }
  const cut = HEADING_EXPLANATION_SEPARATOR.exec(first);
  return cappedTitle(cut === null ? first : first.slice(0, cut.index));
}

export function extractItemsRowFormat(
  $: CheerioAPI,
  baseUrl: string,
): readonly ParsedAgendaItem[] {
  const drafts: ItemDraft[] = [];
  let ancestors: RowLevel[] = [];
  let owner: ItemDraft | null = null;
  let section: string | null = null;

  const markers = $(
    `strong, ${ROW_NUMBER_CELL_SELECTOR}, a[href*='MetaViewer.php']`,
  ).toArray();
  const digitNumbered = $(ROW_NUMBER_CELL_SELECTOR)
    .toArray()
    .some((cell) => ITEM_NUMBER_PATTERN.test($(cell).text().trim()));
  for (const marker of markers) {
    if (marker.name === "strong") {
      if ($(marker).closest("td").length === 0) {
        ancestors = [];
        owner = null;
        section = headingOf(cellLines($, marker));
      }
      continue;
    }
    if (marker.name === "a") {
      if (owner !== null) {
        owner.attachments.push(
          buildMetaViewerAttachment(
            requireString($(marker).attr("href"), "row-format report anchor href"),
            $(marker).text().trim(),
            baseUrl,
          ),
        );
      }
      continue;
    }
    const titleCell = $(marker).nextAll("td").first().get(0);
    if (titleCell === undefined) {
      continue;
    }
    const depth = blockquoteDepth($, marker);
    let parent = ancestors.at(-1);
    while (parent !== undefined && parent.depth >= depth) {
      ancestors.pop();
      parent = ancestors.at(-1);
    }
    const lines = cellLines($, titleCell);
    const numberText = $(marker).text().trim();
    const match = ITEM_NUMBER_PATTERN.exec(numberText) ?? (digitNumbered ? null : OUTLINE_LABEL.exec(numberText));
    if (numberText.length === 0) {
      ancestors.push({ depth, numbered: false });
      owner = null;
      section = headingOf(lines);
      continue;
    }
    ancestors.push({ depth, numbered: true });
    const title = lines[0];
    if (match === null || parent?.numbered === true || title === undefined) {

      continue;
    }
    const rest = lines.slice(1).join(" ");
    owner = {
      number: requireMatchGroup(match, 1),
      title: cappedTitle(title),
      section,
      description: rest.length > 0 ? rest : null,
      attachments: [],
    };
    drafts.push(owner);
  }

  const items: readonly ParsedAgendaItem[] = drafts.map((draft) =>
    Object.freeze({
      number: draft.number,
      title: draft.title,
      section: draft.section,
      action: null,
      description: draft.description,
      attachments: Object.freeze([...draft.attachments]),
    }),
  );
  return Object.freeze([
    ...items,
    ...collectSectionLevelItems($, baseUrl, items, (strong) => isStrongOutsideCell($, strong)),
  ]);
}
