import { classifyAttachment } from "../meeting/attachment-kind.js";
import { openPdf, type OpenPdf, requireIndex } from "@councilalerts/shared";
import {
  otherDocumentsItems,
  OPEN_DOWNLOAD_ACCESS,
  AttachmentKind,
  freshAttachment,
} from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import {
  agendaPdfItemLinks,
  agendaPdfLinks,
  itemizeAgendaPdf,
  projectAgendaPdfItems,
} from "./agenda.js";
import type { AgendaPdfItemLink, AgendaPdfReading } from "./agenda.js";
import { pageReferencedDocuments } from "./page-references.js";
import type { PacketSectionDocuments } from "./packet-sections.js";
import type { PacketDocument, PacketItemDocuments } from "./packet-shape.js";
import { listedUnplaced, outsideLinks, printedLinkTitle } from "./printed-list.js";
import { hasText, readingEachScan, readingEveryScan } from "./ocr-pages.js";
import { readPacketPages } from "./packet-covers.js";
import {
  approvedMinutesDays,
  bookmarksPastAgenda,
  buildPacketExhibitAttachment,
  packetAgendaPages,
  printedPacketDocuments,
} from "./printed-packet.js";
import type { PrintedPacketDocuments } from "./printed-packet.js";
import { readPrintedDate, readPrintedNotice, readPrintedSitting } from "./printed-notice.js";
import type { PrintedAgenda } from "./printed-notice.js";
import { unbookmarkedOutline } from "./report-first-pages.js";

const DROPBOX_HOST = "www.dropbox.com";

const DROPBOX_DOWNLOAD_PARAMETER = "dl";

const FORMAT_KINDS: ReadonlySet<AttachmentKind> = new Set([
  AttachmentKind.Presentation,
  AttachmentKind.Spreadsheet,
  AttachmentKind.Document,
  AttachmentKind.Image,
  AttachmentKind.Audio,
  AttachmentKind.Video,
]);

const FILE_PATH = /\.[A-Za-z0-9]{2,5}$/;

const DOCUMENT_CENTER_FILE = /^\/DocumentCenter\/View\/\d+(?:\/|$)/i;

const WWW_PREFIX = /^www\./;

function fetchableUrl(href: string, agendaUrl: string): URL {
  const resolved = new URL(href, agendaUrl);
  if (resolved.hostname === DROPBOX_HOST) {
    resolved.searchParams.set(DROPBOX_DOWNLOAD_PARAMETER, "1");
  }
  return resolved;
}

function namesDocument(resolved: URL, agendaUrl: string): boolean {
  if (FILE_PATH.test(resolved.pathname) || DOCUMENT_CENTER_FILE.test(resolved.pathname)) {
    return true;
  }
  const site = (hostname: string): string => hostname.replace(WWW_PREFIX, "");
  return site(resolved.hostname) === site(new URL(agendaUrl).hostname);
}

function printedLinkKind(title: string, resolved: URL, agendaUrl: string, onTitle: boolean): AttachmentKind {

  const classified = classifyAttachment(title, resolved.pathname);
  if (FORMAT_KINDS.has(classified)) {
    return classified;
  }
  return onTitle && namesDocument(resolved, agendaUrl) ? AttachmentKind.StaffReport : classified;
}

export interface PrintedLinkAttachmentBuilder {

  (href: string, text: string, onTitle: boolean): ParsedAttachment;
}

export function buildPrintedLinkAttachment(
  href: string,
  text: string,
  agendaUrl: string,
  onTitle: boolean,
): ParsedAttachment {
  const resolved = fetchableUrl(href, agendaUrl);
  const url = resolved.toString();
  const title = printedLinkTitle(text);
  return freshAttachment({
    url,
    title,
    attachmentType: printedLinkKind(title, resolved, agendaUrl, onTitle),
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

export function buildPacketReportAttachment(packetUrl: string, report: PacketDocument): ParsedAttachment {
  return freshAttachment({
    url: packetUrl,
    title: report.title,
    attachmentType: AttachmentKind.StaffReport,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  }, report.pages);
}

export function buildWrittenReportAttachment(url: string, title: string): ParsedAttachment {
  return freshAttachment({
    url,
    title,
    attachmentType: AttachmentKind.StaffReport,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

export interface PrintedPacket {

  readonly url: string;

  readonly bytes: Uint8Array | null;
}

export function printedAgendaPages(reading: AgendaPdfReading): number {
  return reading.lines.reduce((last, line) => Math.max(last, line.pageNumber), 0);
}

async function agendaPagesOf(pdf: OpenPdf, reading: AgendaPdfReading, packet: PrintedPacket): Promise<number> {
  return packet.bytes !== null ? await packetAgendaPages(pdf, reading.pageCount) : printedAgendaPages(reading);
}

export async function itemizePrintedAgenda(
  bytes: Uint8Array,
  buildAttachment: PrintedLinkAttachmentBuilder,
  packet: PrintedPacket | null,
): Promise<PrintedAgenda> {
  return printedAgendaOf(await itemizeAgendaPdf(bytes), bytes, buildAttachment, packet);
}

export interface LinkedAgenda extends PrintedAgenda {

  readonly links: readonly AgendaPdfItemLink[];
}

export async function itemizeLinkedAgenda(
  bytes: Uint8Array,
  buildAttachment: PrintedLinkAttachmentBuilder,
): Promise<LinkedAgenda> {
  const reading = await itemizeAgendaPdf(bytes);
  const agenda = await printedAgendaOf(reading, bytes, buildAttachment, null);
  return Object.freeze({ ...agenda, links: agendaPdfLinks(reading.lines) });
}

export async function printedAgendaOf(
  reading: AgendaPdfReading,
  bytes: Uint8Array,
  buildAttachment: PrintedLinkAttachmentBuilder,
  packet: PrintedPacket | null,
): Promise<PrintedAgenda> {
  const projected = projectAgendaPdfItems(reading.items);
  const read = packet === null ? null : await readPacket(reading, bytes, packet);
  const documents = read === null ? new Map<number, PacketItemDocuments>() : read.documents;
  const sectionsAt = new Map<number, PacketSectionDocuments>(
    read === null ? [] : read.sections.map((section) => [section.firstItem, section]),
  );
  const items = projected.flatMap((item, index): readonly ParsedAgendaItem[] => {
    const held = documents.get(index);
    const linked = agendaPdfItemLinks(reading.lines, requireIndex(reading.items, index, "agenda items")).map((link) =>
      buildAttachment(link.url, link.text, link.onTitle),
    );
    const section = sectionsAt.get(index);
    const own: ParsedAgendaItem = {
      ...item,
      attachments: held === undefined || packet === null ? linked : [...linked, ...packetAttachments(packet.url, held)],
    };
    return section === undefined || packet === null ? [own] : [sectionItem(section, item.section, packet.url), own];
  });
  return Object.freeze({
    items: Object.freeze([
      ...items,
      ...otherDocumentsItem(
        outsideLinks(reading),
        buildAttachment,
        read === null || packet === null
          ? []
          : packetAttachments(packet.url, { reports: [], exhibits: [...read.leading, ...read.unplacedDocuments] }),
      ),
    ]),
    notice: readPrintedNotice(reading.lines.map((line) => line.text)),
    sitting: readPrintedSitting(reading.lines.map((line) => line.text)),
    date: readPrintedDate(reading.lines.map((line) => line.text)),
    unplaced:
      packet === null ? null : await listedUnplaced(reading, bytes, packet, read, printedAgendaPages(reading)),
  });
}

function packetAttachments(packetUrl: string, documents: PacketItemDocuments): readonly ParsedAttachment[] {
  return [
    ...documents.reports.map((report) => buildPacketReportAttachment(packetUrl, report)),
    ...documents.exhibits.map((exhibit) => buildPacketExhibitAttachment(packetUrl, exhibit)),
  ];
}

function sectionItem(section: PacketSectionDocuments, heading: string | null, packetUrl: string): ParsedAgendaItem {
  const attachments = packetAttachments(packetUrl, section.documents);
  return {
    number: section.number,
    title: requireIndex(attachments, 0, "section documents").title,
    section: heading,
    action: null,
    description: null,
    attachments,
  };
}

function otherDocumentsItem(
  links: readonly AgendaPdfItemLink[],
  buildAttachment: PrintedLinkAttachmentBuilder,
  leading: readonly ParsedAttachment[],
): readonly ParsedAgendaItem[] {
  return otherDocumentsItems([...links.map((link) => buildAttachment(link.url, link.text, false)), ...leading]);
}

const MAX_SCANNED_PACKET_PAGES = 1500;

async function readingWholePacket(pdf: OpenPdf, bytes: Uint8Array): Promise<OpenPdf | null> {
  let scanned = 0;
  for (let page = 1; page <= pdf.pageCount; page += 1) {
    scanned += hasText(await pdf.readPage(page)) ? 0 : 1;
  }
  return scanned > MAX_SCANNED_PACKET_PAGES ? null : readingEveryScan(pdf, bytes);
}

async function readPacket(
  reading: AgendaPdfReading,
  bytes: Uint8Array,
  packet: PrintedPacket,
): Promise<PrintedPacketDocuments | null> {
  const pdf = await openPdf(packet.bytes ?? bytes);
  try {
    const agendaPages = await agendaPagesOf(pdf, reading, packet);

    const referenced = await pageReferencedDocuments(pdf, readingEachScan(pdf, packet.bytes ?? bytes), agendaPages, reading);
    if (referenced !== null) {
      return referenced;
    }
    if (bookmarksPastAgenda(pdf.outline, agendaPages)) {
      return await printedPacketDocuments(pdf, agendaPages, reading.items);
    }

    const scanned = await readingWholePacket(pdf, packet.bytes ?? bytes);
    const minutesDays = approvedMinutesDays(reading.items.map((item) => item.title));
    if (scanned === null || unbookmarkedOutline(await readPacketPages(scanned, agendaPages), minutesDays).length === 0) {
      return null;
    }
    return await printedPacketDocuments(scanned, agendaPages, reading.items);
  } finally {
    await pdf.close();
  }
}
