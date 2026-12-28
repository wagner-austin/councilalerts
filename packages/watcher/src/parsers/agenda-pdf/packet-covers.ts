import { type OpenPdf, type PdfOutlineEntry, requireIndex, requireMatchGroup } from "@councilalerts/shared";

import { readPageText } from "./lines.js";
import { normalise, splitBookmarkTitle } from "./packet-join.js";
import { normaliseNumber } from "@councilalerts/civic-sources";
import { collapseWhitespace } from "../../clients/printed-text.js";

export interface PacketCover {

  readonly number: string;

  readonly pageNumber: number;

  readonly title: string;

  readonly refersTo: string | null;
}

const COVER_MAX_LENGTH = 400;

const COVER_PAGE =
  /^(\d{1,2}(?:\.\d{1,2})+)\s+([^a-z]*[A-Z]{3}[^a-z]*?)(?:\s+For additional information on this item, please refer to Item (\d{1,2}(?:\.\d{1,2})+)\b[\s\S]*)?$/;

const BLANK_PAGE = /^\s*this page is intentionally (?:left )?blank\.?\s*$/i;

const PAGE_STAMP =
  /\bITEM\s+(\d{1,2}(?:\.\d{1,2})+)\s*[–-]\s*(AR\b|Attachment\s+[A-Z0-9][A-Z0-9-]*|Exhibit\s+[A-Z0-9][A-Z0-9-]*(?:\s+to\s+Attachment\s+[A-Z0-9][A-Z0-9-]*)?)/;

const PDF_EXTENSION = /\.pdf\s*$/i;

export async function readPacketPages(pdf: OpenPdf, agendaPages: number): Promise<ReadonlyMap<number, string>> {
  const pages = new Map<number, string>();
  for (let pageNumber = agendaPages + 1; pageNumber <= pdf.pageCount; pageNumber += 1) {
    pages.set(pageNumber, await readPageText(pdf, pageNumber));
  }
  return pages;
}

export function readCover(text: string, pageNumber: number): PacketCover | null {
  const whole = collapseWhitespace(text);
  const match = whole.length > COVER_MAX_LENGTH ? null : COVER_PAGE.exec(whole);
  if (match === null) {
    return null;
  }
  const referred = match[3];
  return {
    number: normaliseNumber(requireMatchGroup(match, 1)),
    pageNumber,
    title: requireMatchGroup(match, 2),
    refersTo: referred === undefined ? null : normaliseNumber(referred),
  };
}

export function packetCovers(pages: ReadonlyMap<number, string>): readonly PacketCover[] {
  const covers: PacketCover[] = [];
  for (const [pageNumber, text] of [...pages].sort((a, b) => a[0] - b[0])) {
    const cover = readCover(text, pageNumber);
    if (cover !== null && !covers.some((other) => other.number === cover.number)) {
      covers.push(cover);
    }
  }
  return covers;
}

interface StampRun {

  readonly pageNumber: number;

  readonly label: string | null;
}

function stampRuns(pages: ReadonlyMap<number, string>, number: string, first: number, last: number): readonly StampRun[] {
  const runs: StampRun[] = [];
  let previous: string | undefined;
  for (let pageNumber = first; pageNumber <= last; pageNumber += 1) {
    const text = pages.get(pageNumber);
    if (text === undefined) {
      throw new Error(`PACKET_PAGE_UNREAD: page ${String(pageNumber)} of item ${number}'s documents was not read`);
    }
    if (BLANK_PAGE.test(text)) {
      continue;
    }
    const stamp = PAGE_STAMP.exec(text);
    const label = stamp !== null && normaliseNumber(requireMatchGroup(stamp, 1)) === number ? requireMatchGroup(stamp, 2) : null;
    const key = label === null ? "" : normalise(label);
    if (key !== previous) {
      runs.push({ pageNumber, label });
      previous = key;
    }
  }
  return runs;
}

const DOCUMENT_PLACE = /^\s*\d{1,2}(?:\.\d{1,2})+\s*[-–]\s*(\d{1,2})([a-z]?)\s*[-–]/i;

const LETTER_PLACES = 27;

function documentPlace(title: string): number | null {
  const match = DOCUMENT_PLACE.exec(title);
  if (match === null) {
    return null;
  }
  const letter = requireMatchGroup(match, 2).toLowerCase();
  return Number(requireMatchGroup(match, 1)) * LETTER_PLACES + (letter === "" ? 0 : letter.charCodeAt(0) - "a".charCodeAt(0) + 1);
}

interface ItemBookmark {

  readonly at: number;

  readonly pageNumber: number | null;

  readonly place: number | null;
}

function byPlace(bookmarks: readonly ItemBookmark[]): readonly ItemBookmark[] | null {
  const placed = bookmarks.flatMap((bookmark) => (bookmark.place === null ? [] : [{ bookmark, place: bookmark.place }]));
  return placed.length === bookmarks.length ? placed.sort((a, b) => a.place - b.place).map(({ bookmark }) => bookmark) : null;
}

function placeRun(
  group: readonly ItemBookmark[],
  before: number | null,
  last: number,
  cover: PacketCover,
  pages: ReadonlyMap<number, string>,
  placed: Map<number, number>,
): void {
  const ordered = group.length === 1 ? group : byPlace(group);
  if (ordered === null) {
    return;
  }
  const place = (runs: readonly StampRun[]): void =>
    runs.forEach((run, index) => placed.set(requireIndex(ordered, index, "lost bookmarks").at, run.pageNumber));
  if (before === null) {

    const runs = stampRuns(pages, cover.number, cover.pageNumber + 1, last);
    place(ordered.length === 1 || runs.length !== ordered.length ? runs.slice(0, 1) : runs);
    return;
  }

  const runs = stampRuns(pages, cover.number, before, last);
  if (runs.length === ordered.length + 1 && requireIndex(runs, 0, "stamp runs").pageNumber === before) {
    place(runs.slice(1));
  }
}

function placeItemBookmarks(
  own: readonly ItemBookmark[],
  cover: PacketCover,
  end: number,
  pages: ReadonlyMap<number, string>,
  placed: Map<number, number>,
): void {
  let before: number | null = null;
  let group: ItemBookmark[] = [];
  for (const bookmark of byPlace(own) ?? own) {
    if (bookmark.pageNumber === null) {
      group.push(bookmark);
      continue;
    }
    if (group.length > 0) {
      placeRun(group, before, bookmark.pageNumber - 1, cover, pages, placed);
      group = [];
    }
    before = bookmark.pageNumber;
  }
  if (group.length > 0) {
    placeRun(group, before, end, cover, pages, placed);
  }
}

export function placeLostBookmarks(
  outline: readonly PdfOutlineEntry[],
  covers: readonly PacketCover[],
  pages: ReadonlyMap<number, string>,
  pageCount: number,
): readonly PdfOutlineEntry[] {
  const coverPages = covers.map((cover) => cover.pageNumber).sort((a, b) => a - b);
  const numbers = outline.map((entry) => normaliseNumber(splitBookmarkTitle(entry.title).number));
  const placed = new Map<number, number>();
  for (const cover of covers) {
    const end = (coverPages.find((page) => page > cover.pageNumber) ?? pageCount + 1) - 1;
    const seen = new Set(
      outline.flatMap((entry, at) =>
        numbers[at] === cover.number && entry.pageNumber !== null ? [normalise(entry.title.replace(PDF_EXTENSION, ""))] : [],
      ),
    );
    const own: ItemBookmark[] = [];
    outline.forEach((entry, at) => {
      if (numbers[at] !== cover.number) {
        return;
      }
      const place = documentPlace(entry.title);
      if (entry.pageNumber !== null) {
        if (entry.pageNumber > cover.pageNumber && entry.pageNumber <= end) {
          own.push({ at, pageNumber: entry.pageNumber, place });
        }
        return;
      }
      const key = normalise(entry.title.replace(PDF_EXTENSION, ""));
      if (!seen.has(key)) {
        seen.add(key);
        own.push({ at, pageNumber: null, place });
      }
    });
    placeItemBookmarks(own, cover, end, pages, placed);
  }
  const ordered = outline.filter((_, at) => !placed.has(at));
  for (const [at, page] of [...placed].sort((a, b) => a[1] - b[1])) {

    insertByPage(ordered, { ...requireIndex(outline, at, "packet outline"), pageNumber: page, children: [] });
  }
  return ordered;
}

function insertByPage(outline: PdfOutlineEntry[], entry: PdfOutlineEntry & { readonly pageNumber: number }): void {
  const later = outline.findIndex((other) => other.pageNumber !== null && other.pageNumber > entry.pageNumber);
  outline.splice(later === -1 ? outline.length : later, 0, entry);
}

export function bookmarkCoveredDocuments(
  outline: readonly PdfOutlineEntry[],
  covers: readonly PacketCover[],
  pages: ReadonlyMap<number, string>,
  pageCount: number,
): readonly PdfOutlineEntry[] {
  const coverPages = covers.map((cover) => cover.pageNumber).sort((a, b) => a - b);
  const opened = outline.flatMap((entry) => (entry.pageNumber === null ? [] : [entry.pageNumber]));
  const bookmarked = [...outline];
  for (const cover of covers) {
    const end = (coverPages.find((page) => page > cover.pageNumber) ?? pageCount + 1) - 1;
    if (opened.some((page) => page >= cover.pageNumber && page <= end)) {
      continue;
    }
    for (const run of stampRuns(pages, cover.number, cover.pageNumber + 1, end)) {
      insertByPage(bookmarked, { title: `${cover.number} - ${run.label ?? cover.title}`, pageNumber: run.pageNumber, children: [] });
    }
  }
  return bookmarked;
}
