import { type HttpClient, type HttpGetOptions, isPdfBytes, openPdf } from "@councilalerts/shared";
import {
  buildPrintedLinkAttachment,
  itemizePrintedAgenda,
} from "../parsers/agenda-pdf/printed-links.js";
import { itemizePrintedScan } from "../parsers/agenda-pdf/printed-scan.js";
import { NO_PRINTED_AGENDA } from "../parsers/agenda-pdf/printed-notice.js";
import { printedStartMinutes } from "../parsers/agenda-pdf/start-time.js";
import { buildPageLines, readPageText } from "../parsers/agenda-pdf/lines.js";
import { minutesOpenedOn, splitMinutesByMeeting } from "../parsers/agenda-pdf/minutes-spans.js";
import { readingEachScan } from "../parsers/agenda-pdf/ocr-pages.js";
import type { PrintedAgenda } from "../parsers/agenda-pdf/printed-notice.js";
import type { PrintedLinkAttachmentBuilder } from "../parsers/agenda-pdf/printed-links.js";
import type { MinutesSplit } from "../parsers/agenda-pdf/minutes-spans.js";
import { requireOk } from "./require-ok.js";

export async function fetchPrintedAgenda(http: HttpClient, agendaUrl: string): Promise<PrintedAgenda> {
  return readPrintedAgendaFile(await fetchOkBytes(http, agendaUrl), agendaUrl);
}

export async function readPrintedAgendaFile(bytes: Uint8Array, agendaUrl: string): Promise<PrintedAgenda> {
  return isPdfBytes(bytes) ? readPrintedAgendaBytes(bytes, agendaUrl) : NO_PRINTED_AGENDA;
}

export async function fetchPrintedAgendaWithPacket(http: HttpClient, agendaUrl: string, packetUrl: string): Promise<PrintedAgenda> {
  const bytes = await fetchOkBytes(http, agendaUrl);
  if (!isPdfBytes(bytes)) {
    return NO_PRINTED_AGENDA;
  }
  const packet = await fetchOkBytes(http, packetUrl);
  return itemizePrintedAgenda(bytes, linksAgainst(agendaUrl), isPdfBytes(packet) ? { url: packetUrl, bytes: packet } : null);
}

export function linksAgainst(agendaUrl: string): PrintedLinkAttachmentBuilder {
  return (href, text, onTitle) => buildPrintedLinkAttachment(href, text, agendaUrl, onTitle);
}

export async function fetchOkBytes(http: HttpClient, url: string, options?: HttpGetOptions): Promise<Uint8Array> {
  return requireOk(await http.get(url, options), "PRINTED_AGENDA_FETCH_FAILED", url).bytes;
}

export async function readPrintedAgendaBytes(bytes: Uint8Array, agendaUrl: string): Promise<PrintedAgenda> {
  return itemizePrintedAgenda(bytes, linksAgainst(agendaUrl), { url: agendaUrl, bytes: null });
}

export async function readPrintedScanBytes(bytes: Uint8Array, agendaUrl: string): Promise<PrintedAgenda> {
  return itemizePrintedScan(bytes, linksAgainst(agendaUrl), { url: agendaUrl, bytes: null });
}

export async function fetchMinutesSplit(http: HttpClient, url: string, dates: readonly string[]): Promise<MinutesSplit | null> {
  const bytes = await fetchOkBytes(http, url);
  if (!isPdfBytes(bytes)) {
    return null;
  }
  const pdf = await openPdf(bytes);
  try {
    return await splitMinutesByMeeting(pdf, { first: 1, last: pdf.pageCount }, dates);
  } finally {
    await pdf.close();
  }
}

export async function fetchMinutesOpenedOn(http: HttpClient, url: string, days: ReadonlySet<string>): Promise<string | null> {
  const bytes = await fetchOkBytes(http, url);
  if (!isPdfBytes(bytes)) {
    return null;
  }
  const pdf = readingEachScan(await openPdf(bytes), bytes);
  try {
    return minutesOpenedOn(await readPageText(pdf, 1), days);
  } finally {
    await pdf.close();
  }
}

export async function fetchPrintedStartMinutes(http: HttpClient, agendaUrl: string): Promise<number | null> {
  const bytes = await fetchOkBytes(http, agendaUrl);
  if (!isPdfBytes(bytes)) {
    return null;
  }
  const pdf = await openPdf(bytes);
  try {
    return printedStartMinutes(buildPageLines(await pdf.readPage(1)));
  } finally {
    await pdf.close();
  }
}
