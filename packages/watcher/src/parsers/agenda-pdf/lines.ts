import { groupRows } from "./line-rows.js";

import type { OpenPdf, PdfLink, PdfPageText, PdfTextRun } from "@councilalerts/shared";
import { collapseWhitespace } from "../../clients/printed-text.js";

export interface AgendaPdfSegment {

  readonly left: number;

  readonly right: number;

  readonly text: string;
}

export interface AgendaPdfLine {

  readonly pageNumber: number;

  readonly pageHeight: number;

  readonly pageWidth: number;

  readonly y: number;

  readonly height: number;

  readonly left: number;

  readonly right: number;

  readonly segments: readonly AgendaPdfSegment[];

  readonly text: string;

  readonly firstFont: string;

  readonly lastFont: string;

  readonly links: readonly string[];
}

export const TAB_GAP_FRACTION = 1.0;

const TAB_RUN_FRACTION = 0.5;

const WORD_GAP_FRACTION = 0.15;

const FURNITURE_BAND = 0.12;

const FURNITURE_MIN_PAGES = 2;

const FURNITURE_Y_BUCKET = 6;

function isInk(run: PdfTextRun): boolean {
  return run.text.trim().length > 0;
}

interface OpenSegment {
  left: number;
  right: number;
  text: string;
  spaced: boolean;
  firstFont: string;
  lastFont: string;
}

interface FontedSegment extends AgendaPdfSegment {
  readonly firstFont: string;
  readonly lastFont: string;
}

function rowSegments(row: readonly PdfTextRun[], height: number): FontedSegment[] {
  const segments: FontedSegment[] = [];
  let open: OpenSegment | null = null;
  const close = (segment: OpenSegment): void => {
    segments.push({
      left: segment.left,
      right: segment.right,
      text: collapseWhitespace(segment.text),
      firstFont: segment.firstFont,
      lastFont: segment.lastFont,
    });
  };
  for (const run of row) {
    if (!isInk(run)) {
      if (open !== null && run.width > TAB_RUN_FRACTION * height) {
        close(open);
        open = null;
      } else if (open !== null) {
        open.spaced = true;
      }
      continue;
    }
    if (open !== null && run.x - open.right <= TAB_GAP_FRACTION * height) {
      const wordGap = run.x - open.right > WORD_GAP_FRACTION * height || open.spaced;
      open.text += wordGap ? ` ${run.text}` : run.text;
      open.right = run.x + run.width;
      open.spaced = false;
      open.lastFont = run.font;
      continue;
    }
    if (open !== null) {
      close(open);
    }
    open = {
      left: run.x,
      right: run.x + run.width,
      text: run.text,
      spaced: false,
      firstFont: run.font,
      lastFont: run.font,
    };
  }
  if (open !== null) {
    close(open);
  }
  return segments;
}

function lineLinks(
  links: readonly PdfLink[],
  y: number,
  height: number,
  left: number,
  right: number,
): string[] {
  const top = y - height;
  const urls: string[] = [];
  for (const link of links) {
    const overlaps =
      link.top < y && link.bottom > top && link.left < right && link.right > left;
    if (overlaps && !urls.includes(link.url)) {
      urls.push(link.url);
    }
  }
  return urls;
}

export function buildPageLines(page: PdfPageText): readonly AgendaPdfLine[] {
  const rows = groupRows(page.runs.filter((run) => run.text.length > 0));
  const lines: AgendaPdfLine[] = [];
  for (const row of rows) {
    const { y, height } = row;
    const fonted = rowSegments(row.runs, height);
    const first = fonted[0];
    if (first === undefined) {
      continue;
    }
    const last = fonted.reduce((_, segment) => segment, first);
    lines.push({
      pageNumber: page.pageNumber,
      pageHeight: page.height,
      pageWidth: page.width,
      y,
      height,
      left: first.left,
      right: last.right,
      segments: fonted.map(({ left, right, text }) => ({ left, right, text })),
      text: fonted.map((segment) => segment.text).join(" "),
      firstFont: first.firstFont,
      lastFont: last.lastFont,
      links: lineLinks(page.links, y, height, first.left, last.right),
    });
  }
  return lines;
}

export async function readPageText(pdf: OpenPdf, pageNumber: number): Promise<string> {
  return buildPageLines(await pdf.readPage(pageNumber))
    .map((line) => line.text)
    .join(" ");
}

function furnitureKey(line: AgendaPdfLine): string {
  const text = line.text.replace(/\d+/g, "#").toLowerCase();
  return `${text}@${String(Math.round(line.y / FURNITURE_Y_BUCKET))}`;
}

const PAGE_NUMBER_LINE = /^(?:page\s+)?(\d{1,4})(?:\s+of\s+\d{1,4})?$/i;

function numbersItsPage(line: AgendaPdfLine): boolean {
  const match = PAGE_NUMBER_LINE.exec(line.text.trim());
  return match !== null && Number(match[1]) === line.pageNumber;
}

export function dropRunningFurniture(lines: readonly AgendaPdfLine[]): readonly AgendaPdfLine[] {
  const pagesByKey = new Map<string, Set<number>>();
  const keyed = lines.map((line) => {
    const key = furnitureKey(line);
    let pages = pagesByKey.get(key);
    if (pages === undefined) {
      pages = new Set<number>();
      pagesByKey.set(key, pages);
    }
    pages.add(line.pageNumber);
    return { line, pages };
  });
  return keyed
    .filter(({ line, pages }) => !(inFurnitureBand(line) && (pages.size >= FURNITURE_MIN_PAGES || numbersItsPage(line))))
    .map(({ line }) => line);
}

function inFurnitureBand(line: AgendaPdfLine): boolean {
  return line.y < FURNITURE_BAND * line.pageHeight || line.y > (1 - FURNITURE_BAND) * line.pageHeight;
}

export function bandedLineKeys(lines: readonly AgendaPdfLine[]): ReadonlySet<string> {
  return new Set(lines.filter(inFurnitureBand).map(furnitureKey));
}

export function bandKeysHoldNear(keys: ReadonlySet<string>, key: string): boolean {
  const at = key.lastIndexOf("@");
  const text = key.slice(0, at);
  const bucket = Number(key.slice(at + 1));
  return [bucket - 1, bucket, bucket + 1].some((near) => keys.has(`${text}@${String(near)}`));
}
