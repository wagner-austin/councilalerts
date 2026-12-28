import { classifyAttachment } from "../meeting/attachment-kind.js";
import { type OpenPdf, type PdfOutlineEntry, requireIndex } from "@councilalerts/shared";
import { OPEN_DOWNLOAD_ACCESS, freshAttachment, extractIsoDates } from "@councilalerts/civic-sources";
import type { ParsedAttachment } from "@councilalerts/civic-sources";
import type { AgendaPdfItem } from "./itemize.js";
import { readPageText } from "./lines.js";
import { meetingMinutesTitle, splitMinutesByMeeting } from "./minutes-spans.js";
import {
  bookmarkCoveredDocuments,
  packetCovers,
  placeLostBookmarks,
  readPacketPages,
} from "./packet-covers.js";
import { packetOutlineItemDocuments } from "./packet-outline.js";
import type { PacketOutlineDocuments } from "./packet-outline.js";
import { adoptBySeries, adoptPrintedEntries, unplacedNodes } from "./packet-orphans.js";
import { placeByPrintedItem } from "./packet-printed-items.js";
import { nestPriorReports, outlineAgendaDates, ownAgendaDate } from "./packet-prior-reports.js";
import { placeOnSoleItem } from "./packet-sole-item.js";
import { documentSpan, placeNodes } from "./packet-shape.js";
import type { PacketDocument, PacketItemDocuments, PacketShape } from "./packet-shape.js";
import { opensLikeReport, unbookmarkedOutline } from "./report-first-pages.js";

export interface PrintedPacketDocuments extends PacketOutlineDocuments {

  readonly unplacedDocuments: readonly PacketDocument[];
}

const APPROVES_MINUTES = /\bminutes\b/i;

const LETTER_LABEL = /^[A-Za-z]$/;

const DIGIT_LABEL = /^\d/;

export function printedItemNumbers(item: AgendaPdfItem): readonly string[] {
  const own = item.number.trim().replace(/\.$/, "");
  if (own === "") {
    return [];
  }
  const section = item.sectionNumber === null ? "" : item.sectionNumber.trim().replace(/\.$/, "");
  if (section === "" || !DIGIT_LABEL.test(section)) {
    return [own];
  }
  if (LETTER_LABEL.test(own)) {
    return [own, `${section}${own}`];
  }
  return DIGIT_LABEL.test(own) ? [own, `${section}.${own}`] : [own];
}

export function approvedMinutesDays(titles: readonly string[]): ReadonlySet<string> {
  return new Set(titles.filter((title) => APPROVES_MINUTES.test(title)).flatMap(extractIsoDates));
}

export async function packetAgendaPages(pdf: OpenPdf, agendaPageCount: number): Promise<number> {
  let covers = 0;
  while (covers < pdf.pageCount - agendaPageCount && (await readPageText(pdf, covers + 1)).trim() === "") {
    covers += 1;
  }
  if (covers < pdf.pageCount - agendaPageCount) {
    return covers + agendaPageCount;
  }
  const opening = Math.min(...placeNodes(pdf.outline).map((node) => node.pageNumber));
  return opening === covers + 1 ? covers + agendaPageCount : agendaPageCount;
}

export function bookmarksPastAgenda(outline: readonly PdfOutlineEntry[], agendaPages: number): boolean {
  return !bookmarksMergedParts(outline, agendaPages) && opensPastAgenda(outline, agendaPages);
}

const MERGED_PART = /^(?:part\s+)?\d+(?:\s*[-–]\s*\d+)?$/i;

export function bookmarksMergedParts(outline: readonly PdfOutlineEntry[], agendaPages: number): boolean {
  const [first] = outline;
  return (
    first !== undefined &&
    first.pageNumber === 1 &&
    outline.every((entry) => MERGED_PART.test(entry.title.trim()) && !opensPastAgenda(entry.children, agendaPages))
  );
}

function opensPastAgenda(outline: readonly PdfOutlineEntry[], agendaPages: number): boolean {
  return outline.some(
    (entry) => (entry.pageNumber !== null && entry.pageNumber > agendaPages) || opensPastAgenda(entry.children, agendaPages),
  );
}

export async function printedPacketDocuments(
  pdf: OpenPdf,
  agendaPages: number,
  items: readonly AgendaPdfItem[],
): Promise<PrintedPacketDocuments> {
  const pages = await readPacketPages(pdf, agendaPages);
  const covers = packetCovers(pages);
  const bookmarked = bookmarksPastAgenda(pdf.outline, agendaPages);
  const bookmarks = bookmarked ? pdf.outline : unbookmarkedOutline(pages, approvedMinutesDays(items.map((item) => item.title)));
  const flat = bookmarkCoveredDocuments(placeLostBookmarks(bookmarks, covers, pages, pdf.pageCount), covers, pages, pdf.pageCount);
  const itemNumbers = items.map(printedItemNumbers);
  const coverPages = covers.map((cover) => cover.pageNumber);

  const texts = items.map((item, index) =>
    requireIndex(itemNumbers, index, "printed item numbers").length > 0 ? "" : (item.description ?? ""),
  );
  const keys = items.map((item, index) => ({
    numbers: requireIndex(itemNumbers, index, "printed item numbers"),
    title: item.title,
    reportNames: [],
    text: requireIndex(texts, index, "printed item texts"),
  }));

  const outline = bookmarked
    ? flat
    : nestPriorReports(
      flat,
      pages,
      packetOutlineItemDocuments(flat, pdf.pageCount, agendaPages, keys, covers).unplaced,
      ownAgendaDate(outlineAgendaDates(flat, pages)),
    );
  const byPrintedItem = placeByPrintedItem(
    outline,
    pdf.pageCount,
    coverPages,
    pages,
    itemNumbers,
    items.map((item) => item.title),
    packetOutlineItemDocuments(outline, pdf.pageCount, agendaPages, keys, covers),
  );
  const { documents: found, sections, leading, unplaced } = placeOnSoleItem(
    outline,
    pdf.pageCount,
    coverPages,
    agendaPages,
    items,
    adoptPrintedEntries(
      outline,
      pdf.pageCount,
      coverPages,
      agendaPages,
      texts,
      adoptBySeries(outline, pdf.pageCount, coverPages, agendaPages, byPrintedItem),
    ),
  );
  const checked = new Map<number, PacketItemDocuments>();
  for (const [index, item] of items.entries()) {
    const documents = found.get(index);
    if (documents !== undefined) {
      checked.set(index, await splitApprovedMinutes(pdf, item.title, await checkReports(pdf, documents)));
    }
  }
  const checkedSections = [];
  for (const section of sections) {
    checkedSections.push(Object.freeze({ ...section, documents: await checkReports(pdf, section.documents) }));
  }

  const shape: PacketShape = { nodes: placeNodes(outline), pageCount: pdf.pageCount, coverPages };
  const unplacedDocuments = unplacedNodes(shape, agendaPages, unplaced).map((node) =>
    documentSpan(shape, node.title, node.pageNumber, node.depth),
  );
  return Object.freeze({
    documents: checked,
    sections: Object.freeze(checkedSections),
    leading,
    unplaced,
    unplacedDocuments: Object.freeze(unplacedDocuments),
  });
}

export async function checkReports(pdf: OpenPdf, documents: PacketItemDocuments): Promise<PacketItemDocuments> {
  const reports: PacketDocument[] = [];
  const exhibits: PacketDocument[] = [...documents.exhibits];
  for (const report of documents.reports) {
    (opensLikeReport(await readPageText(pdf, report.pages.first)) ? reports : exhibits).push(report);
  }
  exhibits.sort((a, b) => a.pages.first - b.pages.first);
  return Object.freeze({ reports: Object.freeze(reports), exhibits: Object.freeze(exhibits) });
}

export async function splitApprovedMinutes(
  pdf: OpenPdf,
  itemTitle: string,
  documents: PacketItemDocuments,
): Promise<PacketItemDocuments> {
  const dates = extractIsoDates(itemTitle);
  if (dates.length < 2 || !APPROVES_MINUTES.test(itemTitle)) {
    return documents;
  }
  for (const document of [...documents.reports, ...documents.exhibits]) {
    const split = await splitMinutesByMeeting(pdf, document.pages, dates);
    if (split === null) {
      continue;
    }
    const cover = split.cover === null ? [] : [Object.freeze({ title: document.title, pages: split.cover })];
    const meetings = split.meetings.map((meeting) =>
      Object.freeze({ title: meetingMinutesTitle(meeting.date), pages: meeting.pages }),
    );
    const isReport = documents.reports.includes(document);
    const others = documents.exhibits.filter((exhibit) => exhibit !== document);
    const exhibits = [...others, ...(isReport ? [] : cover), ...meetings].sort((a, b) => a.pages.first - b.pages.first);
    const reports = documents.reports.flatMap((report) => (report === document ? cover : [report]));
    return Object.freeze({ reports: Object.freeze(reports), exhibits: Object.freeze(exhibits) });
  }
  return documents;
}

export function buildPacketExhibitAttachment(packetUrl: string, exhibit: PacketDocument): ParsedAttachment {
  return freshAttachment({
    url: packetUrl,
    title: exhibit.title,
    attachmentType: classifyAttachment(exhibit.title, ""),
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  }, exhibit.pages);
}
