import { extractIsoDates } from "@councilalerts/civic-sources";

import { closesMinutes } from "./minutes-spans.js";
import { printsText } from "./ocr-pages.js";
import type { PdfOutlineEntry } from "@councilalerts/shared";

export interface OpenedDocument {

  readonly title: string;

  readonly pageNumber: number;

  readonly day: string | null;
}

interface TopLevel {

  readonly title: string;

  readonly pageNumber: number;

  readonly children: PdfOutlineEntry[];

  readonly days: readonly string[] | null;
}

function pageAfterMinutes(first: number, next: number, pages: ReadonlyMap<number, string>): number | null {
  const closings = [...pages].filter(([page, text]) => page >= first && closesMinutes(text)).map(([page]) => page);

  const closing = Math.min(...closings);
  const openings = [...pages].filter(([page, text]) => page > closing && page < next && printsText(text)).map(([page]) => page);
  return openings.length === 0 ? null : Math.min(...openings);
}

function frozenEntry(top: TopLevel): PdfOutlineEntry {
  return Object.freeze({ title: top.title, pageNumber: top.pageNumber, children: Object.freeze([...top.children]) });
}

export function boundApprovedMinutes(opened: readonly OpenedDocument[], pages: ReadonlyMap<number, string>): readonly PdfOutlineEntry[] {
  const top: TopLevel[] = [];
  for (const [index, document] of opened.entries()) {
    const before = top.at(-1);
    if (document.day !== null && before !== undefined && before.days !== null && before.days.includes(document.day)) {
      before.children.push(Object.freeze({ title: document.title, pageNumber: document.pageNumber, children: Object.freeze([]) }));
    } else {
      top.push({
        title: document.title,
        pageNumber: document.pageNumber,
        children: [],
        days: document.day === null ? extractIsoDates(document.title) : null,
      });
    }
    const after =
      document.day === null
        ? null
        : pageAfterMinutes(document.pageNumber, opened[index + 1]?.pageNumber ?? Number.POSITIVE_INFINITY, pages);
    if (after !== null) {
      top.push({ title: `Document, page ${String(after)}`, pageNumber: after, children: [], days: null });
    }
  }
  return Object.freeze(top.map(frozenEntry));
}
