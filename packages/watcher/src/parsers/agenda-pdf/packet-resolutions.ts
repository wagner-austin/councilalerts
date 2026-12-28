import type { PdfOutlineEntry } from "@councilalerts/shared";
import { collapseWhitespace } from "../../clients/printed-text.js";

const RESOLUTION_WINDOW = 400;

const RESOLUTION_NUMBER = /\bRESOLUTION\s+NO\b/i;

const RESOLUTION_TITLE = /\bA\s+RESOLUTION\s+OF\s+THE\b/i;

const AFTER_TITLE = /\s(?:WHEREAS\b|NOW,?\s+THEREFORE\b|BE\s+IT\s+RESOLVED\b)/i;

const MAX_TITLE = 600;

export function opensLikeResolution(text: string): boolean {
  const opening = text.slice(0, RESOLUTION_WINDOW);
  return RESOLUTION_NUMBER.test(opening) && RESOLUTION_TITLE.test(opening);
}

function resolutionTitle(text: string): string {
  const title = text.slice(text.search(RESOLUTION_TITLE));
  const end = title.search(AFTER_TITLE);
  return collapseWhitespace(end < 0 ? title : title.slice(0, end)).slice(0, MAX_TITLE);
}

export function resolutionOutline(pages: ReadonlyMap<number, string>): readonly PdfOutlineEntry[] {
  return [...pages]
    .sort(([a], [b]) => a - b)
    .filter(([, text]) => opensLikeResolution(text))
    .map(([pageNumber, text]) => Object.freeze({ title: resolutionTitle(text), pageNumber, children: Object.freeze([]) }));
}
