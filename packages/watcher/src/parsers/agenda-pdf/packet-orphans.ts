import { type PdfOutlineEntry, requireIndex } from "@councilalerts/shared";

import { isProceduralEntry } from "./entries.js";
import { ITEM_KEY } from "./packet-bookmarks.js";
import { MIN_SHARED_WORDS, sameWord } from "./packet-gaps.js";
import { MIN_TITLE_PREFIX, normalise, splitBookmarkTitle, tellingWords } from "./packet-join.js";
import type { PacketOutlineDocuments } from "./packet-outline.js";
import { documentSpan, placeNodes } from "./packet-shape.js";
import type {
  PacketDocument,
  PacketItemDocuments,
  PacketShape,
  PlacedNode,
} from "./packet-shape.js";

export interface AdoptedLeftovers {

  readonly documents: ReadonlyMap<number, PacketItemDocuments>;

  readonly rest: readonly PlacedNode[];
}

export function adoptLeftovers(
  shape: PacketShape,
  documents: ReadonlyMap<number, PacketItemDocuments>,
  leftovers: readonly PlacedNode[],
  itemNumbers: readonly ReadonlySet<string>[],
): AdoptedLeftovers {
  const parents = new Map<number, number>();
  for (const node of shape.nodes) {
    for (const child of node.children) {
      parents.set(child, node.index);
    }
  }
  const adopted = new Map<number, PacketItemDocuments>(documents);
  const holderOf = (node: PlacedNode): readonly [number, PacketItemDocuments] | null => {
    for (const [index, found] of adopted) {
      if ([...found.reports, ...found.exhibits].some((d) => d.title === node.title && d.pages.first === node.pageNumber)) {
        return [index, found];
      }
    }
    return null;
  };
  const adoptedBy = (node: PlacedNode): readonly [number, PacketItemDocuments] | null => {
    const parent = parents.get(node.index);
    if (parent === undefined) {
      return null;
    }
    const above = requireIndex(shape.nodes, parent, "packet outline");
    return holderOf(above) ?? adoptedBy(above);
  };

  const heldBelow = (node: PlacedNode): readonly (readonly [number, PacketItemDocuments])[] => {
    const own = holderOf(node);
    return own === null ? node.children.flatMap((child) => heldBelow(requireIndex(shape.nodes, child, "packet outline"))) : [own];
  };
  const sectionHolder = (node: PlacedNode): readonly [number, PacketItemDocuments] | null => {
    const parentIndex = parents.get(node.index);
    if (parentIndex === undefined) {
      return null;
    }
    const parent = requireIndex(shape.nodes, parentIndex, "packet outline");
    const section = splitBookmarkTitle(parent.title).number;
    const inSection = itemNumbers.flatMap((numbers, index) => ([...numbers].some((number) => numbersInSection(number, section)) ? [index] : []));
    const holders = new Map(
      parent.children.flatMap((sibling) => (sibling === node.index ? [] : heldBelow(requireIndex(shape.nodes, sibling, "packet outline")))),
    );
    const [holder, ...others] = [...holders];
    return holder !== undefined && others.length === 0 && inSection.length === 1 && inSection[0] === holder[0] ? holder : null;
  };
  const rest = leftovers.filter((node) => {
    const holder = adoptedBy(node) ?? sectionHolder(node);
    if (holder === null) {
      return true;
    }
    const [index, held] = holder;
    const exhibits = [...held.exhibits, documentSpan(shape, node.title, node.pageNumber, node.depth)];
    adopted.set(index, { reports: held.reports, exhibits: exhibits.sort((a, b) => a.pages.first - b.pages.first) });
    return false;
  });
  return { documents: adopted, rest };
}

function numbersInSection(number: string, section: string): boolean {
  return section !== "" && number.length > section.length && number.startsWith(section) && !/\d/.test(number.charAt(section.length));
}

export function unplacedNodes(shape: PacketShape, agendaPages: number, unplaced: readonly string[]): readonly PlacedNode[] {
  const left = new Map<string, number>();
  for (const title of unplaced) {
    left.set(title, (left.get(title) ?? 0) + 1);
  }
  return shape.nodes.filter((node) => {
    const count = left.get(node.title) ?? 0;
    if (node.pageNumber <= agendaPages || count === 0) {
      return false;
    }
    left.set(node.title, count - 1);
    return true;
  });
}

export function adoptBySeries(
  outline: readonly PdfOutlineEntry[],
  pageCount: number,
  coverPages: readonly number[],
  agendaPages: number,
  read: PacketOutlineDocuments,
): PacketOutlineDocuments {
  const shape: PacketShape = { nodes: placeNodes(outline), pageCount, coverPages };
  const wordsOf = (title: string): readonly string[] => [...tellingWords(splitBookmarkTitle(title).rest)];
  const named = [...read.documents].map(([index, held]) => ({
    index,
    titles: [...held.reports, ...held.exhibits].map((document) => wordsOf(document.title)),
  }));
  const added = new Map<number, PacketDocument[]>();
  const adopted: string[] = [];
  for (const node of unplacedNodes(shape, agendaPages, read.unplaced)) {
    const own = wordsOf(node.title);
    const shares = (words: readonly string[]): boolean =>
      own.filter((word) => words.some((other) => sameWord(word, other))).length >= MIN_SHARED_WORDS;
    const holders = named.filter((item) => item.titles.some(shares));
    if (holders.length === 1) {
      const holder = requireIndex(holders, 0, "series holders").index;
      added.set(holder, [...(added.get(holder) ?? []), documentSpan(shape, node.title, node.pageNumber, node.depth)]);
      adopted.push(node.title);
    }
  }
  const documents = new Map(
    [...read.documents].map(([index, held]) => {
      const exhibits = [...held.exhibits, ...(added.get(index) ?? [])].sort((a, b) => a.pages.first - b.pages.first);
      return [index, Object.freeze({ reports: held.reports, exhibits: Object.freeze(exhibits) })] as const;
    }),
  );

  const unplaced = read.unplaced.filter((title) => {
    const at = adopted.indexOf(title);
    if (at < 0) {
      return true;
    }
    adopted.splice(at, 1);
    return false;
  });
  return Object.freeze({ ...read, documents, unplaced: Object.freeze(unplaced) });
}

export function adoptPrintedEntries(
  outline: readonly PdfOutlineEntry[],
  pageCount: number,
  coverPages: readonly number[],
  agendaPages: number,
  texts: readonly string[],
  read: PacketOutlineDocuments,
): PacketOutlineDocuments {
  const shape: PacketShape = { nodes: placeNodes(outline), pageCount, coverPages };
  const printed = texts.map((text) => ` ${normalise(text)} `);
  const documents = new Map<number, PacketItemDocuments>(read.documents);
  const adopted: PacketDocument[] = [];
  const left = unplacedNodes(shape, agendaPages, read.unplaced);
  for (const node of left) {
    const entry = normalise(node.title.replace(ITEM_KEY, ""));
    const holders =
      ITEM_KEY.test(node.title) && entry.length >= MIN_TITLE_PREFIX
        ? printed.flatMap((text, index) => (text.includes(` ${entry} `) ? [index] : []))
        : [];
    if (holders.length !== 1) {
      continue;
    }
    const holder = requireIndex(holders, 0, "printed entry holders");
    const report = documentSpan(shape, node.title, node.pageNumber, node.depth + 1);
    const exhibits = node.children
      .map((child) => requireIndex(shape.nodes, child, "packet outline"))
      .map((child) => documentSpan(shape, child.title, child.pageNumber, child.depth));
    const held = documents.get(holder) ?? { reports: [], exhibits: [] };
    documents.set(
      holder,
      Object.freeze({
        reports: Object.freeze([...held.reports, report].sort((a, b) => a.pages.first - b.pages.first)),
        exhibits: Object.freeze([...held.exhibits, ...exhibits].sort((a, b) => a.pages.first - b.pages.first)),
      }),
    );
    adopted.push(report, ...exhibits);
  }

  const inside = new Map<string, number>();
  for (const node of left) {
    if (adopted.some((document) => document.pages.first <= node.pageNumber && node.pageNumber <= document.pages.last)) {
      inside.set(node.title, (inside.get(node.title) ?? 0) + 1);
    }
  }
  const unplaced = read.unplaced.filter((title) => {
    const count = inside.get(title) ?? 0;
    if (count === 0) {
      return true;
    }
    inside.set(title, count - 1);
    return false;
  });
  return Object.freeze({ ...read, documents, unplaced: Object.freeze(unplaced) });
}

export interface TitledItem {

  readonly title: string;

  readonly listsReport: boolean;
}

export function adoptByTitle(
  shape: PacketShape,
  documents: ReadonlyMap<number, PacketItemDocuments>,
  leftovers: readonly PlacedNode[],
  items: readonly TitledItem[],
): AdoptedLeftovers {
  const adopted = new Map<number, PacketItemDocuments>(documents);
  const rest = leftovers.filter((node) => {
    const title = normalise(node.title);
    const named = items.flatMap((item, index) => (item.title === title ? [index] : []));
    const index = named.length === 1 ? requireIndex(named, 0, "titled items") : null;
    const item = index === null ? null : requireIndex(items, index, "packet items");
    if (index === null || item === null || adopted.has(index) || (!item.listsReport && isProceduralEntry(item.title))) {
      return true;
    }
    adopted.set(index, { reports: [documentSpan(shape, node.title, node.pageNumber, node.depth)], exhibits: [] });
    return false;
  });
  return { documents: adopted, rest };
}
