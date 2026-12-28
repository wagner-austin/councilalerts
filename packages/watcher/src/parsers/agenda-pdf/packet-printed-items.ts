import { type PdfOutlineEntry, requireIndex, requireMatchGroup } from "@councilalerts/shared";

import { normalise } from "./packet-join.js";
import { normaliseNumber } from "@councilalerts/civic-sources";
import type { PacketOutlineDocuments } from "./packet-outline.js";
import { documentSpan, placeNodes } from "./packet-shape.js";
import type { PacketItemDocuments, PacketShape, PlacedNode } from "./packet-shape.js";

const PRINTED_ITEM = /^\s*Agenda Item\s*-\s*(\d{1,2}(?:\.[A-Za-z0-9]{1,3})*)\.?(?=\s)/i;

const SUBJECT = /\bSUBJECT\s*:\s*(\S[^]*)$/i;

const SUBJECT_WINDOW = 600;

const SUBJECT_PREFIX = 40;

const MIN_SUBJECT_TITLE = 16;

const ITEM_RANGE = /^\s*Items\s+(\d{1,3}(?:\.\d{1,3})*)\s*[-–]\s*(\d{1,3}(?:\.\d{1,3})*)(?=\s|$)/i;

export function placeByPrintedItem(
  outline: readonly PdfOutlineEntry[],
  pageCount: number,
  coverPages: readonly number[],
  pages: ReadonlyMap<number, string>,
  itemNumbers: readonly (readonly string[])[],
  itemTitles: readonly string[],
  read: PacketOutlineDocuments,
): PacketOutlineDocuments {
  const shape: PacketShape = { nodes: placeNodes(outline), pageCount, coverPages };
  const numbers = itemNumbers.map((own) => new Set(own.map(normaliseNumber)));
  const titles = itemTitles.map((title) => normalise(title).slice(0, SUBJECT_PREFIX));

  const subjectOf = (text: string): readonly number[] => {
    const subject = SUBJECT.exec(text.slice(0, SUBJECT_WINDOW));
    if (subject === null) {
      return [];
    }
    const printed = normalise(requireMatchGroup(subject, 1));
    const named = titles.flatMap((title, index) => (title.length >= MIN_SUBJECT_TITLE && printed.startsWith(title) ? [index] : []));
    return named.length === 1 ? named : [];
  };
  const documents = new Map<number, PacketItemDocuments>(read.documents);

  const goesBy = (number: string): number => {
    const holders = numbers.flatMap((own, index) => (own.has(normaliseNumber(number)) ? [index] : []));
    return holders.length === 1 ? requireIndex(holders, 0, "item holding a number") : -1;
  };
  const holdersOf = (node: PlacedNode, text: string): readonly number[] => {
    const printed = PRINTED_ITEM.exec(text);
    const range = ITEM_RANGE.exec(node.title);
    if (printed !== null) {
      const holder = goesBy(requireMatchGroup(printed, 1));
      return holder < 0 ? [] : [holder];
    }
    if (range === null) {
      return subjectOf(text);
    }
    const first = goesBy(requireMatchGroup(range, 1));
    const last = goesBy(requireMatchGroup(range, 2));
    return first < 0 || last < first ? [] : numbers.slice(first, last + 1).map((_, offset) => first + offset);
  };

  const held = (node: PlacedNode): boolean =>
    [...documents.values()].some((own) =>
      [...own.reports, ...own.exhibits].some((d) => d.title === node.title && d.pages.first === node.pageNumber),
    );
  const unplaced = read.unplaced.filter((title) => {
    for (const node of shape.nodes) {
      const text = pages.get(node.pageNumber);
      const holders = node.title === title && !held(node) && text !== undefined ? holdersOf(node, text) : [];
      if (holders.length > 0) {
        const span = documentSpan(shape, node.title, node.pageNumber, node.depth);
        for (const holder of holders) {
          const held = documents.get(holder) ?? { reports: [], exhibits: [] };
          documents.set(holder, {
            reports: [...held.reports, span].sort((a, b) => a.pages.first - b.pages.first),
            exhibits: held.exhibits,
          });
        }
        return false;
      }
    }
    return true;
  });
  return Object.freeze({ ...read, documents, unplaced: Object.freeze(unplaced) });
}
