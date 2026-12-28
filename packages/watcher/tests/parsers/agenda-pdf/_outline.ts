import type { PacketOutlineItem } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import type { PacketItemDocuments } from "../../../src/parsers/agenda-pdf/packet-shape.js";
import type { PdfOutlineEntry } from "@councilalerts/shared";

export function mark(title: string, pageNumber: number | null, children: readonly PdfOutlineEntry[] = []): PdfOutlineEntry {
  return { title, pageNumber, children };
}

export function item(number: string, title: string, reportNames: readonly string[] = []): PacketOutlineItem {
  return { numbers: [number], title, reportNames, text: "" };
}

export function rows(
  documents: ReadonlyMap<number, PacketItemDocuments>,
  index: number,
): { reports: readonly (readonly [string, number, number])[]; exhibits: readonly (readonly [string, number, number])[] } | null {
  const found = documents.get(index);
  if (found === undefined) {
    return null;
  }
  return {
    reports: found.reports.map((d) => [d.title, d.pages.first, d.pages.last] as const),
    exhibits: found.exhibits.map((d) => [d.title, d.pages.first, d.pages.last] as const),
  };
}
