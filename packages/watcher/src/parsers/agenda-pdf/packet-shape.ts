import { requirePageSpan } from "@councilalerts/civic-sources";
import type { PageSpan } from "@councilalerts/civic-sources";

import type { PdfOutlineEntry } from "@councilalerts/shared";

export interface PacketDocument {

  readonly title: string;

  readonly pages: PageSpan;
}

export interface PacketItemDocuments {

  readonly reports: readonly PacketDocument[];

  readonly exhibits: readonly PacketDocument[];
}

export interface PlacedNode {
  readonly title: string;
  readonly pageNumber: number;
  readonly depth: number;

  readonly index: number;

  readonly children: readonly number[];
}

export interface PacketShape {

  readonly nodes: readonly PlacedNode[];

  readonly pageCount: number;

  readonly coverPages: readonly number[];
}

export const NO_DOCUMENT_TITLE =
  /\b(?:affidavit|certificate|certification|declaration|proof)\s+of\s+posting\b|\bintentionally\s+(?:left\s+)?blank\b/i;

function openingPage(entry: PdfOutlineEntry): number | null {
  if (entry.pageNumber !== null) {
    return entry.pageNumber;
  }
  for (const child of entry.children) {
    const page = openingPage(child);
    if (page !== null) {
      return page;
    }
  }
  return null;
}

export function placeNodes(outline: readonly PdfOutlineEntry[]): readonly PlacedNode[] {
  if (outline.every((entry) => entry.pageNumber === null)) {
    const files = outline.flatMap((entry) => {
      const pageNumber = openingPage(entry);
      return pageNumber === null ? [] : [{ title: entry.title, pageNumber }];
    });
    return files.map(({ title, pageNumber }, index) => ({ title, pageNumber, depth: 0, index, children: [] }));
  }
  const nodes: PlacedNode[] = [];
  const walk = (entries: readonly PdfOutlineEntry[], depth: number): readonly number[] => {
    const placed: number[] = [];
    for (const entry of entries) {
      if (entry.pageNumber === null) {
        continue;
      }
      const index = nodes.length;
      const children: number[] = [];
      nodes.push({ title: entry.title, pageNumber: entry.pageNumber, depth, index, children });
      children.push(...walk(entry.children, depth + 1));
      placed.push(index);
    }
    return placed;
  };
  walk(outline, 0);
  return nodes;
}

export function documentSpan(shape: PacketShape, title: string, start: number, depth: number): PacketDocument {
  const later = [
    ...shape.nodes.filter((node) => node.depth <= depth && node.pageNumber > start).map((node) => node.pageNumber),
    ...shape.coverPages.filter((page) => page > start),
  ];
  const last = later.length === 0 ? shape.pageCount : Math.min(...later) - 1;
  return { title, pages: requirePageSpan(start, last, `packet document "${title}"`) };
}
