import type { PageSpan } from "@councilalerts/civic-sources";
import type { PacketDocument, PacketItemDocuments } from "../../parsers/agenda-pdf/packet-shape.js";
import { requirePageSpan } from "@councilalerts/civic-sources";
import { buildPageLines } from "../../parsers/agenda-pdf/lines.js";
import { MIN_SHARED_WORDS } from "../../parsers/agenda-pdf/packet-gaps.js";
import { normalise, tellingWords } from "../../parsers/agenda-pdf/packet-join.js";
import { type OpenPdf, type PdfOutlineEntry, requireIndex, requireMatchGroup, joinIsoDate, requireMonthNumber } from "@councilalerts/shared";

import type { AgendaLinkItem } from "./agenda.js";

const HEADING_WINDOW = 1500;

const REPORT_HEADING = /Meeting Agenda Group|^Item No\.\s*\d/m;

const LONG_DATE = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\b/gi;

const PRINTED_ITEM = /\bItem(?:\s+No\.|:)\s*(\d{1,2})?\.?\s*([A-Z])\.?\s*$/m;

const MIN_TITLE_KEY = 4;

export interface AgendaLinkPacketReading {

  readonly documents: ReadonlyMap<number, PacketItemDocuments>;

  readonly unplaced: readonly string[];
}

export interface AgendaLinkBoundFile {

  readonly title: string;

  readonly pages: PageSpan;
}

export interface AgendaLinkReadFile extends AgendaLinkBoundFile {

  readonly heading: string;
}

export function agendaLinkKey(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function printedDays(text: string): readonly string[] {
  return [...text.matchAll(LONG_DATE)].map((m) =>
    joinIsoDate(requireMatchGroup(m, 3), requireMonthNumber(requireMatchGroup(m, 1)), requireMatchGroup(m, 2)),
  );
}

export function agendaLinkBoundFiles(outline: readonly PdfOutlineEntry[], pageCount: number): readonly AgendaLinkBoundFile[] {

  const marks = outline.flatMap((entry) => (entry.pageNumber === null ? [] : [{ title: entry.title.trim(), page: entry.pageNumber }]));
  if (marks[0]?.page !== 1) {
    return [];
  }
  return marks.slice(1).map((mark, index) => {
    const next = marks[index + 2];
    const last = next === undefined ? pageCount : Math.max(mark.page, next.page - 1);
    return { title: mark.title, pages: requirePageSpan(mark.page, last, `packet file "${mark.title}"`) };
  });
}

function itemServed(
  heading: string,
  items: readonly AgendaLinkItem[],
  reported: ReadonlySet<number>,
  numbered: ReadonlySet<number>,
): number | null {
  const label = printedItemLabel(heading);
  const [added] = [...numbered].filter(
    (index) => label !== null && !reported.has(index) && agendaLinkKey(requireIndex(items, index, "the added items").number) === label.number,
  );
  if (added !== undefined) {
    return added;
  }
  const page = agendaLinkKey(heading);
  const titled = items
    .map((item, index) => ({
      index,
      title: agendaLinkKey(item.title),
      section: agendaLinkKey(item.section),
      number: agendaLinkKey(item.number),
    }))
    .filter((item) => item.title.length >= MIN_TITLE_KEY && page.includes(item.title));
  const longest = Math.max(0, ...titled.map((item) => item.title.length));
  const best = titled.filter((item) => item.title.length === longest);
  const inSection = best.filter((item) => page.includes(item.section));
  const chosen = (best.length > 1 && inSection.length > 0 ? inSection : best).filter((item) => !reported.has(item.index));

  const byNumber = chosen.filter((item) => label !== null && item.number === label.number);
  const byLetter = chosen.filter((item) => label !== null && item.number.endsWith(label.letter));
  return (byNumber[0] ?? byLetter[0] ?? chosen[0])?.index ?? null;
}

function leadingItem(file: AgendaLinkReadFile, items: readonly AgendaLinkItem[], before: number): number | null {
  const words = tellingWords(normalise(`${file.title} ${file.heading}`));
  const shared = items.slice(0, before).map((item) => [...tellingWords(normalise(item.title))].filter((word) => words.has(word)).length);
  const most = Math.max(0, ...shared);
  const best = shared.flatMap((count, index) => (count === most ? [index] : []));
  return most >= MIN_SHARED_WORDS && best.length === 1 ? requireIndex(best, 0, "the leading file's item") : null;
}

function printedItemLabel(heading: string): { readonly number: string; readonly letter: string } | null {
  const match = PRINTED_ITEM.exec(heading);
  if (match === null) {
    return null;
  }
  const letter = requireMatchGroup(match, 2);
  return { number: `${match[1] ?? ""}${letter}`, letter };
}

export function placeAgendaLinkFiles(
  files: readonly AgendaLinkReadFile[],
  meetingDate: string,
  items: readonly AgendaLinkItem[],
  numbered: ReadonlySet<number>,
): AgendaLinkPacketReading {
  const held = new Map<number, { reports: PacketDocument[]; exhibits: PacketDocument[] }>();
  const unplaced: string[] = [];
  const hold = (index: number, file: AgendaLinkReadFile, isReport: boolean): void => {
    const documents = held.get(index) ?? { reports: [], exhibits: [] };
    held.set(index, documents);
    (isReport ? documents.reports : documents.exhibits).push(Object.freeze({ title: file.title, pages: file.pages }));
  };

  let leading: AgendaLinkReadFile[] | null = [];
  let current: number | null = null;
  for (const file of files) {
    const isReport = REPORT_HEADING.test(file.heading) && printedDays(file.heading).includes(meetingDate);
    if (isReport) {
      current = itemServed(file.heading, items, new Set([...held].filter(([, d]) => d.reports.length > 0).map(([index]) => index)), numbered);
      for (const early of leading ?? []) {
        const index = current === null ? null : leadingItem(early, items, current);
        if (index === null) {
          unplaced.push(early.title);
        } else {
          hold(index, early, false);
        }
      }
      leading = null;
    }
    if (current === null) {
      if (leading === null) {
        unplaced.push(file.title);
      } else {
        leading.push(file);
      }
      continue;
    }
    hold(current, file, isReport);
  }
  unplaced.push(...(leading ?? []).map((file) => file.title));
  return Object.freeze({
    documents: new Map(
      [...held].map(([index, d]) => [index, Object.freeze({ reports: Object.freeze(d.reports), exhibits: Object.freeze(d.exhibits) })]),
    ),
    unplaced: Object.freeze(unplaced),
  });
}

export async function agendaLinkPageHeading(pdf: OpenPdf, pageNumber: number): Promise<string> {
  return buildPageLines(await pdf.readPage(pageNumber))
    .map((line) => line.text)
    .join("\n")
    .slice(0, HEADING_WINDOW);
}

export async function readAgendaLinkPacket(
  pdf: OpenPdf,
  meetingDate: string,
  items: readonly AgendaLinkItem[],
): Promise<AgendaLinkPacketReading> {
  const bound = agendaLinkBoundFiles(pdf.outline, pdf.pageCount);
  const files: AgendaLinkReadFile[] = [];
  for (const file of bound) {
    files.push({ ...file, heading: await agendaLinkPageHeading(pdf, file.pages.first) });
  }
  return placeAgendaLinkFiles(files, meetingDate, items, new Set());
}
