import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { openPdf, type OpenPdf, type PdfOutlineEntry, requireIndex, requireMatchGroup } from "@councilalerts/shared";

import { itemizeAgendaLines } from "./itemize.js";
import type { AgendaPdfItem } from "./itemize.js";
import { findAgendaEnd } from "./agenda-end.js";
import { opensSession, readAgendaLabel } from "./labels.js";
import { buildPageLines, dropRunningFurniture } from "./lines.js";
import type { AgendaPdfLine } from "./lines.js";
import { opensOnMinutesHeading } from "./minutes-spans.js";
import { readingEveryPage, readingScans } from "./ocr-pages.js";
import { isPresentation } from "./presentation.js";

const AGENDA_BOOKMARK = /agenda/i;

const SESSION_TOP_LINES = 3;

export function opensSessionAtTop(pageLines: readonly AgendaPdfLine[]): boolean {
  const top = pageLines.slice(0, SESSION_TOP_LINES);
  const label = top.findIndex((line) => readAgendaLabel(line) !== null);
  return top.slice(0, label === -1 ? top.length : label).some(opensSession);
}

export interface AgendaPdfReading {

  readonly lines: readonly AgendaPdfLine[];

  readonly items: readonly AgendaPdfItem[];

  readonly outline: readonly PdfOutlineEntry[];

  readonly pageCount: number;
}

export function agendaLastPage(outline: readonly PdfOutlineEntry[], pageCount: number): number {
  const opening = outline.findIndex((entry) => entry.pageNumber !== null);
  const leading = opening === -1 ? outline : outline.slice(0, opening);
  const named = leading.find((entry) => AGENDA_BOOKMARK.test(entry.title));
  const placed = [
    ...(named === undefined ? [] : [{ ...named, pageNumber: 1 }]),
    ...outline.filter(
      (entry): entry is PdfOutlineEntry & { readonly pageNumber: number } => entry.pageNumber !== null,
    ),
  ];
  const first = placed[0];
  if (first === undefined || !AGENDA_BOOKMARK.test(first.title)) {
    return pageCount;
  }
  if (placed.some((entry) => entry.pageNumber === first.pageNumber && !AGENDA_BOOKMARK.test(entry.title))) {
    return pageCount;
  }
  const next = placed.find((entry) => entry.pageNumber > first.pageNumber && !AGENDA_BOOKMARK.test(entry.title));
  return next === undefined ? pageCount : next.pageNumber - 1;
}

export async function itemizeAgendaPdf(bytes: Uint8Array): Promise<AgendaPdfReading> {
  return itemizeReadAs(bytes, readingScans);
}

export async function itemizeScanPdf(bytes: Uint8Array): Promise<AgendaPdfReading> {
  return itemizeReadAs(bytes, readingEveryPage);
}

async function itemizeReadAs(
  bytes: Uint8Array,
  reading: (pdf: OpenPdf, bytes: Uint8Array, lastPage: number) => OpenPdf,
): Promise<AgendaPdfReading> {
  const opened = await openPdf(bytes);
  if (await isPresentation(opened)) {
    await opened.close();
    return { lines: [], items: [], outline: opened.outline, pageCount: opened.pageCount };
  }
  const lastPage = agendaLastPage(opened.outline, opened.pageCount);
  const pdf = reading(opened, bytes, lastPage);
  const read: AgendaPdfLine[] = [];
  try {
    let ended = false;
    for (let pageNumber = 1; pageNumber <= lastPage; pageNumber += 1) {
      const pageLines = buildPageLines(await pdf.readPage(pageNumber));

      if (
        (ended && !opensSessionAtTop(pageLines)) ||
        (pageNumber > 1 && opensOnMinutesHeading(pageLines.map((line) => line.text).join(" ")))
      ) {
        break;
      }
      read.push(...pageLines);
      ended = findAgendaEnd(pageLines) !== null;
    }
  } finally {
    await pdf.close();
  }
  const lines = dropRunningFurniture(read);
  return { lines, items: itemizeAgendaLines(lines), outline: pdf.outline, pageCount: pdf.pageCount };
}

export interface AgendaPdfItemLink {

  readonly url: string;

  readonly text: string;

  readonly onTitle: boolean;
}

const URL_AUTHORITY = /^[a-z][a-z0-9+.-]*:(?:\/\/)?([^/?#]+)/i;

const WRAPPED_AUTHORITY = /^https?:\/\/([^/?#]+)/i;

const RESOLVED_HOST = /\/(www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?=[/?#]|$)/i;

function linkAuthorities(url: string): readonly string[] {
  const own = URL_AUTHORITY.exec(url);
  if (own === null) {
    return [];
  }
  const query = url.indexOf("?");
  const carried = query < 0 ? [] : [...new URLSearchParams(url.slice(query + 1)).values()];
  const wrapped = carried.flatMap((value) => {
    const authority = WRAPPED_AUTHORITY.exec(value);
    return authority === null ? [] : [requireMatchGroup(authority, 1)];
  });
  const resolved = RESOLVED_HOST.exec(url.slice(own[0].length));
  return [requireMatchGroup(own, 1), ...wrapped, ...(resolved === null ? [] : [requireMatchGroup(resolved, 1)])];
}

function printsItsAddress(text: string, url: string): boolean {

  const printed = text.toLowerCase();
  return linkAuthorities(url).some((authority) => printed.includes(authority.toLowerCase()));
}

export function agendaPdfItemLinks(lines: readonly AgendaPdfLine[], item: AgendaPdfItem): readonly AgendaPdfItemLink[] {
  return documentLinksOf(lines, item.firstLine, item.lastLine, item.titleLastLine);
}

export function agendaPdfLinks(lines: readonly AgendaPdfLine[]): readonly AgendaPdfItemLink[] {
  return documentLinksOf(lines, 0, lines.length - 1, -1);
}

const NOT_A_DOCUMENT = /^(?:mailto:|tel:|https?:\/\/[^/?#]+\/?$)/i;

const MEETING_SERVICE =
  /^https?:\/\/(?:[a-z0-9-]+\.)*(?:zoom\.us|zoomgov\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com|gotomeeting\.com|gotowebinar\.com|meet\.google\.com)(?:[/?#:]|$)/i;

const LAW_SOURCE =
  /^https?:\/\/(?:[a-z0-9-]+\.)*(?:westlaw\.com|leginfo\.legislature\.ca\.gov|law\.justia\.com|codelibrary\.amlegal\.com|library\.municode\.com|codepublishing\.com|ecode360\.com|qcode\.us)(?:[/?#:]|$)/i;

const LINK_PROTECTION = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:safelinks\.protection\.outlook\.com|linkprotect\.cudasvc\.com)[/?]/i;

function unprotectedLink(url: string): string {
  if (!LINK_PROTECTION.test(url)) {
    return url;
  }
  const carried = [...new URLSearchParams(url.slice(url.indexOf("?") + 1)).values()];
  return carried.find((value) => WRAPPED_AUTHORITY.test(value)) ?? url;
}

const BREAKS_INSIDE_ADDRESS = /[-./]$/;

function addressText(lines: readonly AgendaPdfLine[], index: number): string {
  const line = requireIndex(lines, index, "agenda lines");
  const next = lines[index + 1];
  return next !== undefined && BREAKS_INSIDE_ADDRESS.test(line.text) ? `${line.text}${next.text}` : line.text;
}

const WEBSITE_TEXT = /\bweb ?(?:site|page)\b/i;

const FILE_PATH = /\.[a-z0-9]{2,5}$/i;

function linksAWebPage(text: string, url: string): boolean {
  return WEBSITE_TEXT.test(text) && !FILE_PATH.test(url.replace(/[?#].*$/, ""));
}

function documentLinksOf(
  lines: readonly AgendaPdfLine[],
  first: number,
  last: number,
  titleLast: number,
): readonly AgendaPdfItemLink[] {
  const links = new Map<string, AgendaPdfItemLink>();
  const addresses = new Set<string>();
  for (let index = first; index <= last; index += 1) {
    const line = requireIndex(lines, index, "agenda lines");
    const text = addressText(lines, index);
    for (const url of line.links.map(unprotectedLink)) {
      if (
        NOT_A_DOCUMENT.test(url) ||
        MEETING_SERVICE.test(url) ||
        LAW_SOURCE.test(url) ||
        printsItsAddress(text, url) ||
        linksAWebPage(text, url)
      ) {
        addresses.add(url);
      } else if (!links.has(url)) {
        links.set(url, { url, text: line.text, onTitle: index <= titleLast });
      }
    }
  }
  return Object.freeze([...links.values()].filter((link) => !addresses.has(link.url)));
}

export function projectAgendaPdfItems(items: readonly AgendaPdfItem[]): readonly ParsedAgendaItem[] {
  return Object.freeze(
    items.map((item) => ({
      number: item.number,
      title: item.title,
      section: item.section,
      action: null,
      description: item.description,
      attachments: [],
    })),
  );
}
