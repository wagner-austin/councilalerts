import type { DownloadAccessHeaders, ParsedAgendaItem } from "@councilalerts/civic-sources";
import { agendaLastPage } from "../../parsers/agenda-pdf/agenda.js";
import { packetOutlineItemDocuments } from "../../parsers/agenda-pdf/packet-outline.js";
import { buildPacketExhibitAttachment } from "../../parsers/agenda-pdf/printed-packet.js";
import { buildPacketReportAttachment } from "../../parsers/agenda-pdf/printed-links.js";
import { openPdf, type PdfOutlineEntry } from "@councilalerts/shared";
import type { OnBaseAgendaPacket } from "./download.js";

export interface OnBasePacketOutline {

  readonly url: string;

  readonly outline: readonly PdfOutlineEntry[];

  readonly pageCount: number;
}

export interface OnBasePacketPlacement {

  readonly items: readonly ParsedAgendaItem[];

  readonly unplaced: readonly string[] | null;
}

export async function readPacketOutline(packet: OnBaseAgendaPacket): Promise<OnBasePacketOutline> {
  const pdf = await openPdf(packet.bytes);
  try {
    return { url: packet.url, outline: pdf.outline, pageCount: pdf.pageCount };
  } finally {
    await pdf.close();
  }
}

export function placeFromPacket(
  items: readonly ParsedAgendaItem[],
  unread: ReadonlySet<number>,
  packet: OnBasePacketOutline,
  access: DownloadAccessHeaders,
): OnBasePacketPlacement {
  const agendaPages = agendaLastPage(packet.outline, packet.pageCount);
  if (agendaPages === packet.pageCount) {
    return { items, unplaced: null };
  }
  const read = packetOutlineItemDocuments(
    packet.outline,
    packet.pageCount,
    agendaPages,
    items.map((item) => ({ numbers: [], title: item.title, reportNames: [], text: "" })),
    [],
  );
  const placed = items.map((item, index): ParsedAgendaItem => {
    const held = read.documents.get(index);
    if (!unread.has(index) || held === undefined) {
      return item;
    }
    const attachments = [
      ...held.reports.map((report) => buildPacketReportAttachment(packet.url, report)),
      ...held.exhibits.map((exhibit) => buildPacketExhibitAttachment(packet.url, exhibit)),
    ].map((attachment) => Object.freeze({ ...attachment, downloadAccess: access }));
    return Object.freeze({ ...item, attachments: Object.freeze(attachments) });
  });
  return {
    items: Object.freeze(placed),
    unplaced: Object.freeze([...read.leading.map((document) => document.title), ...read.unplaced]),
  };
}
