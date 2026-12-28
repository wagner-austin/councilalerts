import { requireIndex, requireMatchGroup } from "@councilalerts/shared";

import { splitBookmarkTitle } from "./packet-join.js";
import { documentSpan, NO_DOCUMENT_TITLE } from "./packet-shape.js";
import type {
  PacketDocument,
  PacketItemDocuments,
  PacketShape,
  PlacedNode,
} from "./packet-shape.js";

export interface PacketSectionDocuments {

  readonly number: string;

  readonly firstItem: number;

  readonly documents: PacketItemDocuments;
}

const SECTION_NUMBER = /^(\d{1,3})\.0$/;

const SECTION_ITEM_NUMBER = /^(\d{1,3})\.\d/;

export function leftoverBookmarks(
  shape: PacketShape,
  agendaPages: number,
  itemNodes: ReadonlySet<number>,
  documents: ReadonlyMap<number, PacketItemDocuments>,
): readonly PlacedNode[] {
  const { nodes, coverPages } = shape;
  const held = [...documents.values()].flatMap((found) => [...found.reports, ...found.exhibits]);
  const holdsItem = (node: PlacedNode): boolean =>
    itemNodes.has(node.index) ||
    node.children.some((child) => holdsItem(requireIndex(nodes, child, "packet outline")));
  const noDocumentPages = new Set(nodes.filter((node) => NO_DOCUMENT_TITLE.test(node.title)).map((node) => node.pageNumber));
  const leftovers: PlacedNode[] = [];
  const walk = (node: PlacedNode): void => {
    const page = node.pageNumber;
    if (
      page > agendaPages &&
      !holdsItem(node) &&
      !held.some((document) => document.pages.first <= page && page <= document.pages.last)
    ) {
      if (!noDocumentPages.has(page) && !coverPages.includes(page)) {
        leftovers.push(node);
      }
      return;
    }
    node.children.forEach((child) => walk(requireIndex(nodes, child, "packet outline")));
  };
  nodes.filter((node) => node.depth === 0).forEach(walk);
  return Object.freeze(leftovers);
}

export function splitSectionDocuments(
  shape: PacketShape,
  leftovers: readonly PlacedNode[],
  itemNumbers: readonly ReadonlySet<string>[],
): { readonly sections: readonly PacketSectionDocuments[]; readonly rest: readonly PlacedNode[] } {

  const firstItems = new Map<string, number>();
  itemNumbers.forEach((numbers, index) => {
    for (const number of numbers) {
      const match = SECTION_ITEM_NUMBER.exec(number);
      if (match !== null && !firstItems.has(requireMatchGroup(match, 1))) {
        firstItems.set(requireMatchGroup(match, 1), index);
      }
    }
  });
  const bySection = new Map<string, { firstItem: number; reports: PacketDocument[] }>();
  const rest: PlacedNode[] = [];
  for (const node of leftovers) {
    const number = splitBookmarkTitle(node.title).number;
    const section = SECTION_NUMBER.exec(number);
    const firstItem = section === null ? undefined : firstItems.get(requireMatchGroup(section, 1));
    if (firstItem === undefined) {
      rest.push(node);
      continue;
    }
    const found = bySection.get(number) ?? { firstItem, reports: [] };
    found.reports.push(documentSpan(shape, node.title, node.pageNumber, node.depth));
    bySection.set(number, found);
  }
  return Object.freeze({
    sections: Object.freeze(
      [...bySection].map(([number, { firstItem, reports }]) =>
        Object.freeze({
          number,
          firstItem,
          documents: Object.freeze({ reports: Object.freeze(reports), exhibits: Object.freeze([]) }),
        }),
      ),
    ),
    rest: Object.freeze(rest),
  });
}
