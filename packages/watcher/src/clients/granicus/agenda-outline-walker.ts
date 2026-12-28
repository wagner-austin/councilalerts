import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { blockquoteDepth, buildMetaViewerAttachment } from "./dom-helpers.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { requireMatchGroup, requireString } from "@councilalerts/shared";

import { collectSectionLevelItems, isStrongAloneInCell } from "./section-level-items.js";
import { cleanText } from "../html-dom.js";
import { cappedTitle } from "../printed-text.js";

export const OUTLINE_NUMBER_CELL_SELECTOR = "td[width='30px']";

const PRINTED_NUMBER = /^(\d+(?:\.\d+)?[A-Za-z]?|[ivxlc]+|[A-Za-z])[.)]?(.*)$/;

interface OutlineRow {
  readonly number: string;
  readonly title: string;
  readonly rest: string | null;
  readonly depth: number;
  readonly part: string | null;
  readonly parent: OutlineRow | null;
  readonly children: OutlineRow[];
  readonly documents: ParsedAttachment[];

  readonly printed: string[];
}

function readTitleCell($: CheerioAPI, cell: Element): { readonly title: string; readonly rest: string | null } {
  const strong = $(cell).find("strong").first();
  if (strong.length === 0) {
    throw new Error(
      `GRANICUS_OUTLINE_ROW_UNREADABLE: a title cell prints no <strong>: ${JSON.stringify(cleanText($(cell)).slice(0, 120))}`,
    );
  }
  const remainder = $(cell).clone();
  remainder.find("strong").first().remove();
  const rest = cleanText(remainder);
  return { title: cleanText(strong), rest: rest.length > 0 ? rest : null };
}

function ownerAt(open: readonly OutlineRow[], depth: number): OutlineRow | undefined {
  return open.filter((row) => row.depth < depth).at(-1);
}

function isLine(row: OutlineRow): boolean {
  const parent = row.parent;
  if (parent === null || row.documents.length > 0) {
    return false;
  }
  return /^\d+$/.test(parent.number) || parent.documents.length > 0 || isLine(parent);
}

function isSection(row: OutlineRow): boolean {
  return row.documents.length === 0 && row.children.some((child) => !isLine(child));
}

function sectionOf(row: OutlineRow): string | null {
  for (let above = row.parent; above !== null; above = above.parent) {
    if (isSection(above)) {
      return above.title.replace(/[.:](?:\s.*)?$/, "");
    }
  }
  return row.part;
}

function ownText(row: OutlineRow): readonly string[] {
  return row.rest === null ? row.printed : [row.rest, ...row.printed];
}

function linesOf(row: OutlineRow): readonly OutlineRow[] {
  return row.children.filter(isLine).flatMap((line) => [line, ...linesOf(line)]);
}

function lineText(line: OutlineRow): string {
  return [`${line.number}. ${line.title}`, ...ownText(line)].join(" ");
}

export function extractItemsOutlineFormat(
  $: CheerioAPI,
  baseUrl: string,
): readonly ParsedAgendaItem[] {
  const rows: OutlineRow[] = [];
  const headings = new Set<Element>();
  let open: OutlineRow[] = [];
  let part: string | null = null;

  const markers = $(
    `strong, ${OUTLINE_NUMBER_CELL_SELECTOR}, a[href*='MetaViewer.php']`,
  ).toArray();
  for (const marker of markers) {
    const depth = blockquoteDepth($, marker);
    if (marker.name === "strong") {
      const text = cleanText($(marker));
      if (text.length === 0 || !isStrongAloneInCell($, marker)) {
        continue;
      }
      const owner = ownerAt(open, depth);
      if (owner === undefined) {
        headings.add(marker);
        part = cappedTitle(text);
        open = [];
      } else {
        owner.printed.push(text);
      }
      continue;
    }
    if (marker.name === "a") {
      ownerAt(open, depth)?.documents.push(
        buildMetaViewerAttachment(
          requireString($(marker).attr("href"), "outline-format document anchor href"),
          cleanText($(marker)),
          baseUrl,
        ),
      );
      continue;
    }
    const numberText = cleanText($(marker));
    const titleCell = $(marker).nextAll("td").first().get(0);
    const printed = PRINTED_NUMBER.exec(numberText);
    if (titleCell === undefined || printed === null) {
      throw new Error(
        `GRANICUS_OUTLINE_ROW_UNREADABLE: the number cell ${JSON.stringify(numberText)} ` +
          (titleCell === undefined ? "has no title cell beside it" : "prints no number"),
      );
    }
    open = open.filter((row) => row.depth < depth);
    const parent = open.at(-1) ?? null;
    const cell = readTitleCell($, titleCell);
    const row: OutlineRow = {
      number: requireMatchGroup(printed, 1),
      title: cappedTitle(requireMatchGroup(printed, 2) + cell.title),
      rest: cell.rest,
      depth,
      part,
      parent,
      children: [],
      documents: [],
      printed: [],
    };
    parent?.children.push(row);
    open.push(row);
    rows.push(row);
  }

  const printedBefore = new Set<string>();
  const items: ParsedAgendaItem[] = rows
    .filter((row) => !isLine(row) && !isSection(row))
    .filter((row) => {
      const key = `${row.number}\u0000${row.title}`;
      const again = row.documents.length === 0 && printedBefore.has(key);
      printedBefore.add(key);
      return !again;
    })
    .map((row) => {
      const text = [...ownText(row), ...linesOf(row).map(lineText)].join(" ");
      return Object.freeze({
        number: row.number,
        title: row.title,
        section: sectionOf(row),
        action: null,
        description: text.length > 0 ? text : null,
        attachments: Object.freeze([...row.documents]),
      });
    });
  return Object.freeze([
    ...items,
    ...collectSectionLevelItems($, baseUrl, items, (strong) => headings.has(strong)),
  ]);
}
