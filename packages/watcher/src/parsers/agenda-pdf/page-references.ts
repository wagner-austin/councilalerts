import { type OpenPdf, type PdfOutlineEntry, requireIndex, requireMatchGroup, requireNumber } from "@councilalerts/shared";
import { requirePageSpan } from "@councilalerts/civic-sources";

import type { AgendaPdfReading } from "./agenda.js";
import { isProceduralEntry } from "./entries.js";
import type { AgendaPdfItem } from "./itemize.js";
import { buildPageLines, readPageText } from "./lines.js";
import { placeNodes } from "./packet-shape.js";
import type { PacketDocument, PacketItemDocuments } from "./packet-shape.js";
import { opensOnMinutes } from "./minutes-spans.js";
import { hasText } from "./ocr-pages.js";
import { packetOutlineItemDocuments } from "./packet-outline.js";
import type { PacketOutlineDocuments } from "./packet-outline.js";
import {
  nestPriorReports,
  outlineAgendaDates,
  ownAgendaDate,
  printedAgendaDate,
} from "./packet-prior-reports.js";
import {
  approvedMinutesDays,
  bookmarksPastAgenda,
  checkReports,
  printedItemNumbers,
} from "./printed-packet.js";
import type { PrintedPacketDocuments } from "./printed-packet.js";
import { opensLikeReport, reportOutline } from "./report-first-pages.js";

const PACKET_PAGE_REFERENCE = /\bPage\s+(\d{1,4})\s*$/;

const PAGE_WORD_AT_END = /\bPage\s*$/;

const NUMBER_ALONE = /^\s*(\d{1,4})\s*$/;

const PAGE_STAMP = /^(?:Page\s+)?(\d{1,4})$/;

const MIN_REFERENCES = 2;

const STAMP_SEARCH_PAGES = 5;

const MAX_PAGES_BEFORE_REFERENCES = 40;

const SUBJECT_LINE = /\bSUBJECT\s*:/i;

const OPENING_CHARS = 600;

export function printedPacketPage(reading: AgendaPdfReading, index: number): number | null {
  const item = requireIndex(reading.items, index, "agenda items");
  for (let at = item.firstLine; at <= item.lastLine; at += 1) {
    const text = requireIndex(reading.lines, at, "agenda lines").text;
    const match = PACKET_PAGE_REFERENCE.exec(text);
    if (match !== null) {
      return Number(match[1]);
    }
    const next = at < item.lastLine && PAGE_WORD_AT_END.test(text) ? NUMBER_ALONE.exec(requireIndex(reading.lines, at + 1, "agenda lines").text) : null;
    if (next !== null) {
      return Number(requireMatchGroup(next, 1));
    }
  }
  return null;
}

async function pageStamp(pdf: OpenPdf, pageNumber: number): Promise<number | null> {
  const [first] = buildPageLines(await pdf.readPage(pageNumber));
  const stamp = PAGE_STAMP.exec(first === undefined ? "" : first.text.trim());
  return stamp === null ? null : Number(requireMatchGroup(stamp, 1));
}

export async function pageReferencedDocuments(
  pdf: OpenPdf,
  scans: OpenPdf,
  agendaPages: number,
  reading: AgendaPdfReading,
): Promise<PrintedPacketDocuments | null> {
  const references = reading.items.flatMap((_, index) => {
    const page = printedPacketPage(reading, index);
    return page === null ? [] : [{ index, page }];
  });
  if (references.length < MIN_REFERENCES || references.some((reference, at) => at > 0 && reference.page <= requireIndex(references, at - 1, "page references").page)) {
    return null;
  }
  const bookmarked = bookmarksPastAgenda(pdf.outline, agendaPages);
  const offset =
    (await stampedOffset(pdf, agendaPages, references)) ??
    (await openingOffset(pdf, scans, agendaPages, references, "image")) ??
    (bookmarked ? null : await openingOffset(pdf, scans, agendaPages, references, "text"));
  if (offset === null) {
    return null;
  }
  const documents = new Map<number, PacketItemDocuments>();
  const referencedDates: (string | null)[] = [];
  for (const [at, reference] of references.entries()) {
    const next = references[at + 1];
    const first = reference.page + offset;
    const last = next === undefined ? pdf.pageCount : next.page + offset - 1;
    const title = requireIndex(reading.items, reference.index, "agenda items").title;
    const span = { title, pages: requirePageSpan(first, last, `packet pages of "${title}"`) };
    documents.set(reference.index, await checkReports(scans, { reports: [span], exhibits: [] }));
    referencedDates.push(printedAgendaDate(await readPageText(scans, first)));
  }
  const start = requireIndex(references, 0, "page references").page + offset;

  const unreferenced = reading.items.flatMap((item, index) => (references.some((reference) => reference.index === index) ? [] : [{ index, item }]));
  const keys = unreferenced.map(({ item }) => {
    const numbers = printedItemNumbers(item);
    return { numbers, title: item.title, reportNames: [], text: numbers.length > 0 ? "" : (item.description ?? "") };
  });
  const joinBefore = (outline: readonly PdfOutlineEntry[]): PacketOutlineDocuments =>
    packetOutlineItemDocuments(outline, start - 1, agendaPages, keys, []);
  const opened = bookmarked ? null : await openedBefore(scans, agendaPages, start, reading);

  const before =
    opened === null
      ? placeNodes(pdf.outline).flatMap((node) =>
        node.depth === 0 && node.pageNumber > agendaPages && node.pageNumber < start
          ? [{ title: node.title, pageNumber: node.pageNumber, children: [] }]
          : [],
      )
      : nestPriorReports(
        opened.outline,
        opened.pages,
        joinBefore(opened.outline).unplaced,
        ownAgendaDate([...outlineAgendaDates(opened.outline, opened.pages), ...referencedDates]),
      );
  const joined = joinBefore(before);
  for (const [at, held] of joined.documents) {
    documents.set(requireIndex(unreferenced, at, "unreferenced items").index, await checkReports(scans, held));
  }

  const loose = before.flatMap(({ title, pageNumber }, at) => {
    const first = requireNumber(pageNumber, "the page a bookmark before the first span opens");
    const next = before.slice(at + 1).find((later) => requireNumber(later.pageNumber, "the page a later bookmark opens") > first);
    const last = (next === undefined ? start : requireNumber(next.pageNumber, "the next bookmark's page")) - 1;
    return joined.unplaced.includes(title) ? [{ title, pages: requirePageSpan(first, last, `packet pages of "${title}"`) }] : [];
  });
  const paired = pairedInOrder(loose, joined.documents, unreferenced, requireIndex(references, 0, "page references").index);
  for (const [index, report] of paired) {
    documents.set(index, await checkReports(scans, { reports: [report], exhibits: [] }));
  }
  const unplacedDocuments = paired.size === 0 ? loose : [];
  const unplaced = joined.unplaced.filter((title) => paired.size === 0 || !loose.some((document) => document.title === title));

  const sections = [];
  for (const section of joined.sections) {
    sections.push(
      Object.freeze({
        ...section,
        firstItem: requireIndex(unreferenced, section.firstItem, "unreferenced items").index,
        documents: await checkReports(scans, section.documents),
      }),
    );
  }
  return Object.freeze({
    documents,
    sections: Object.freeze(sections),
    leading: joined.leading,
    unplaced: Object.freeze(unplaced),
    unplacedDocuments: Object.freeze(unplacedDocuments),
  });
}

function pairedInOrder(
  loose: readonly PacketDocument[],
  held: ReadonlyMap<number, PacketItemDocuments>,
  unreferenced: readonly { readonly index: number; readonly item: AgendaPdfItem }[],
  firstReferenced: number,
): ReadonlyMap<number, PacketDocument> {
  const waiting = unreferenced.flatMap(({ index, item }, at) =>
    index < firstReferenced && !held.has(at) && printedItemNumbers(item).length > 0 && !isProceduralEntry(item.title) ? [index] : [],
  );
  if (loose.length === 0 || waiting.length !== loose.length) {
    return new Map();
  }
  const pairs = waiting.map((index, at): readonly [number, PacketDocument] => [index, requireIndex(loose, at, "loose documents")]);

  const firsts = [
    ...[...held].map(([at, documents]): readonly [number, number] => [
      requireIndex(unreferenced, at, "unreferenced items").index,
      Math.min(...[...documents.reports, ...documents.exhibits].map((document) => document.pages.first)),
    ]),
    ...pairs.map(([index, document]): readonly [number, number] => [index, document.pages.first]),
  ].sort(([a], [b]) => a - b);
  const rising = firsts.every(([, first], at) => at === 0 || first > requireIndex(firsts, at - 1, "first pages")[1]);
  return rising ? new Map(pairs) : new Map();
}

async function openedBefore(
  scans: OpenPdf,
  agendaPages: number,
  start: number,
  reading: AgendaPdfReading,
): Promise<{ readonly outline: readonly PdfOutlineEntry[]; readonly pages: ReadonlyMap<number, string> }> {
  const pages = new Map<number, string>();
  for (let pageNumber = agendaPages + 1; pageNumber < start; pageNumber += 1) {
    pages.set(pageNumber, await readPageText(scans, pageNumber));
  }
  const minutesDays = approvedMinutesDays(reading.items.map((item) => item.title));
  return { outline: reportOutline(pages, minutesDays), pages };
}

interface PageReference {
  readonly index: number;
  readonly page: number;
}

async function stampedOffset(pdf: OpenPdf, agendaPages: number, references: readonly PageReference[]): Promise<number | null> {
  const last = Math.min(pdf.pageCount, agendaPages + STAMP_SEARCH_PAGES);
  for (let pageNumber = agendaPages + 1; pageNumber <= last; pageNumber += 1) {
    const stamp = await pageStamp(pdf, pageNumber);
    if (stamp !== null) {
      const offset = pageNumber - stamp;
      for (const reference of references) {
        const referenced = reference.page + offset;
        if (referenced > pdf.pageCount || (await pageStamp(pdf, referenced)) !== reference.page) {
          return null;
        }
      }
      return offset;
    }
  }
  return null;
}

async function openingOffset(
  pdf: OpenPdf,
  scans: OpenPdf,
  agendaPages: number,
  references: readonly PageReference[],
  kind: "image" | "text",
): Promise<number | null> {
  const ofKind = new Map<number, boolean>();
  const everyOfKind = async (offset: number): Promise<boolean> => {
    for (const reference of references) {
      const pageNumber = reference.page + offset;
      const known = ofKind.get(pageNumber) ?? hasText(await pdf.readPage(pageNumber)) === (kind === "text");
      ofKind.set(pageNumber, known);
      if (!known) {
        return false;
      }
    }
    return true;
  };
  const lowest = agendaPages + 1 - requireIndex(references, 0, "page references").page;
  const highest = pdf.pageCount - requireIndex(references, references.length - 1, "page references").page;
  let base: number | null = null;
  for (let offset = lowest; offset <= highest && base === null; offset += 1) {
    base = (await everyOfKind(offset)) ? offset : null;
  }
  if (base === null) {
    return null;
  }
  for (let offset = base; offset <= Math.min(highest, base + MAX_PAGES_BEFORE_REFERENCES); offset += 1) {
    if ((await everyOfKind(offset)) && (await opensEveryReference(scans, references, offset))) {
      return offset;
    }
  }
  return null;
}

async function opensEveryReference(scans: OpenPdf, references: readonly PageReference[], offset: number): Promise<boolean> {
  for (const reference of references) {
    const text = await readPageText(scans, reference.page + offset);
    if (!opensLikeReport(text) && !opensOnMinutes(text) && !SUBJECT_LINE.test(text.slice(0, OPENING_CHARS))) {
      return false;
    }
  }
  return true;
}
