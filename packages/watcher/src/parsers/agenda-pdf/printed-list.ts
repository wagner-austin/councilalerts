import { agendaPdfItemLinks, agendaPdfLinks } from "./agenda.js";
import type { AgendaPdfItemLink, AgendaPdfReading } from "./agenda.js";
import { bandedLineKeys, bandKeysHoldNear, buildPageLines } from "./lines.js";
import type { AgendaPdfLine } from "./lines.js";
import { readingEveryScan, readingScans } from "./ocr-pages.js";
import type { PacketOutlineDocuments } from "./packet-outline.js";
import { packetAgendaPages } from "./printed-packet.js";
import type { PrintedPacket } from "./printed-links.js";
import { openPdf, type OpenPdf } from "@councilalerts/shared";

const UNLABELLED_LINK_TITLE = "Linked Document";

export function printedLinkTitle(text: string): string {
  return text.length > 0 ? text : UNLABELLED_LINK_TITLE;
}

export function outsideLinks(reading: AgendaPdfReading): readonly AgendaPdfItemLink[] {
  const held = new Set(reading.items.flatMap((item) => agendaPdfItemLinks(reading.lines, item).map((link) => link.url)));
  return Object.freeze(agendaPdfLinks(reading.lines).filter((link) => !held.has(link.url)));
}

async function agendaBandKeys(pdf: OpenPdf, agendaPages: number): Promise<ReadonlySet<string>> {
  const keys = new Set<string>();
  for (let page = 1; page <= agendaPages; page += 1) {
    for (const key of bandedLineKeys(buildPageLines(await pdf.readPage(page)))) {
      keys.add(key);
    }
  }
  return keys;
}

const AGENDA_PAGE_HEADER =
  /\bagenda(?:\s+(?:#\/#\/#|special|regular|adjourned|joint|[^\w\s#]+))*\s*[-–|,:]?\s*page\s*#|\bpage\s*#\s*of\s*#.*\bagenda(?:\s+(?:#\/#\/#|special|regular|adjourned|joint|[^\w\s#]+))*\s*(?:@|$)/;

const CLOSING_NOTICE = /\bforegoing agenda\b/i;

const CLOSING_NOTICE_WINDOW = 200;

function opensOnClosingNotice(lines: readonly AgendaPdfLine[]): boolean {
  return CLOSING_NOTICE.test(
    lines
      .map((line) => line.text)
      .join(" ")
      .slice(0, CLOSING_NOTICE_WINDOW),
  );
}

async function carriesOnlyTheAgenda(pdf: OpenPdf, firstPage: number, agendaKeys: ReadonlySet<string>): Promise<boolean> {
  for (let page = firstPage; page <= pdf.pageCount; page += 1) {
    const lines = buildPageLines(await pdf.readPage(page));
    const keys = [...bandedLineKeys(lines)];
    if (!keys.some((key) => bandKeysHoldNear(agendaKeys, key) || AGENDA_PAGE_HEADER.test(key)) && !opensOnClosingNotice(lines)) {
      return false;
    }
  }
  return true;
}

interface ScanReadings {

  readonly agenda: OpenPdf;

  readonly past: OpenPdf;
}

async function openScanReadings(bytes: Uint8Array, agendaPages: number): Promise<ScanReadings> {
  const pdf = await openPdf(bytes);

  return { agenda: readingScans(pdf, bytes, agendaPages), past: readingEveryScan(pdf, bytes) };
}

async function holdsOnlyItsAgenda(bytes: Uint8Array, agendaPages: number, packetBytes: Uint8Array | null): Promise<boolean> {
  const file = await openScanReadings(bytes, agendaPages);
  try {
    const agendaKeys = await agendaBandKeys(file.agenda, agendaPages);
    if (packetBytes === null) {
      return await carriesOnlyTheAgenda(file.past, agendaPages + 1, agendaKeys);
    }
    const separate = await openScanReadings(packetBytes, 0);
    try {
      return (
        (separate.past.pageCount <= (await packetAgendaPages(separate.agenda, file.past.pageCount)) &&
          (await carriesOnlyTheAgenda(file.past, agendaPages + 1, agendaKeys))) ||
        (await carriesOnlyTheAgenda(separate.past, 1, agendaKeys))
      );
    } finally {
      await separate.past.close();
    }
  } finally {
    await file.past.close();
  }
}

export async function listedUnplaced(
  reading: AgendaPdfReading,
  bytes: Uint8Array,
  packet: PrintedPacket,
  read: PacketOutlineDocuments | null,
  agendaPages: number,
): Promise<readonly string[] | null> {
  if (read !== null) {
    return read.unplaced;
  }
  const agendaOnly =
    (packet.bytes === null && reading.pageCount <= agendaPages) || (await holdsOnlyItsAgenda(bytes, agendaPages, packet.bytes));
  return agendaOnly ? Object.freeze([]) : null;
}
