import { type PdfOutlineEntry, requireIndex } from "@councilalerts/shared";

import {
  ATTACHMENT_LABEL,
  insideMinutes,
  isNestedLetteredAttachment,
  keysItems,
  LETTERED_ATTACHMENT,
  wrapsItems,
} from "./packet-bookmarks.js";
import { isProceduralEntry } from "./entries.js";
import type { PacketCover } from "./packet-covers.js";
import { adoptByTitle, adoptLeftovers } from "./packet-orphans.js";
import {
  identifiersOf,
  joinItems,
  normalise,
  splitBookmarkTitle,
  tellingWords,
} from "./packet-join.js";
import { normaliseNumber } from "@councilalerts/civic-sources";
import type { ItemKey } from "./packet-join.js";
import { leftoverBookmarks, splitSectionDocuments } from "./packet-sections.js";
import type { PacketSectionDocuments } from "./packet-sections.js";
import { documentSpan, NO_DOCUMENT_TITLE, placeNodes } from "./packet-shape.js";
import type {
  PacketDocument,
  PacketItemDocuments,
  PacketShape,
  PlacedNode,
} from "./packet-shape.js";

export interface PacketOutlineItem {

  readonly numbers: readonly string[];

  readonly title: string;

  readonly reportNames: readonly string[];

  readonly text: string;
}

export interface PacketOutlineDocuments {

  readonly documents: ReadonlyMap<number, PacketItemDocuments>;

  readonly sections: readonly PacketSectionDocuments[];

  readonly leading: readonly PacketDocument[];

  readonly unplaced: readonly string[];
}

const REPORT_TITLE = /\b(?:staff|agenda|item)\s+report\b/i;

const LETTER_A = "a".charCodeAt(0);

function siblingDocumentsOf(
  nodes: readonly PlacedNode[],
  node: PlacedNode,
  numbers: ReadonlySet<string>,
  itemNodes: ReadonlySet<number>,
): readonly PlacedNode[] {
  const siblings: PlacedNode[] = [];
  for (const later of nodes.slice(node.index + 1)) {
    if (later.depth < node.depth) {
      break;
    }
    if (later.depth > node.depth) {
      continue;
    }
    const number = splitBookmarkTitle(later.title).number;
    const counts =
      ATTACHMENT_LABEL.test(later.title) ||
      (numbers.size > 0
        ? numbers.has(number)
        : LETTERED_ATTACHMENT.test(later.title) && number === String.fromCharCode(LETTER_A + siblings.length));
    if (itemNodes.has(later.index) || !counts) {
      break;
    }
    siblings.push(later);
  }
  return siblings;
}

function runStartOf(
  nodes: readonly PlacedNode[],
  node: PlacedNode,
  numbers: ReadonlySet<string>,
  itemNodes: ReadonlySet<number>,
  agendaPages: number,
): PlacedNode {
  let start = node;
  for (const earlier of nodes.slice(0, node.index).reverse()) {
    if (earlier.depth < node.depth) {
      break;
    }
    if (earlier.depth > node.depth) {
      continue;
    }
    if (
      earlier.pageNumber <= agendaPages ||
      itemNodes.has(earlier.index) ||
      !numbers.has(splitBookmarkTitle(earlier.title).number)
    ) {
      break;
    }
    start = earlier;
  }
  return start;
}

function withReferredDocuments(
  shape: PacketShape,
  covers: readonly PacketCover[],
  itemNumbers: readonly ReadonlySet<string>[],
  read: ReadDocuments,
  agendaPages: number,
): ReadonlyMap<number, PacketItemDocuments> {
  const documents = new Map(read.documents);
  itemNumbers.forEach((numbers, index) => {
    const referred = covers.flatMap((cover) =>
      cover.refersTo !== null && numbers.has(cover.number) ? [cover.refersTo] : [],
    );
    const spans = shape.nodes
      .filter(
        (node) =>
          node.depth === 0 &&
          node.pageNumber > agendaPages &&
          !read.itemNodes.has(node.index) &&
          !NO_DOCUMENT_TITLE.test(node.title) &&
          referred.includes(normaliseNumber(splitBookmarkTitle(node.title).number)),
      )
      .map((node) => documentSpan(shape, node.title, node.pageNumber, node.depth));
    if (spans.length === 0) {
      return;
    }
    const found = documents.get(index);
    documents.set(
      index,
      Object.freeze({
        reports: Object.freeze([...spans, ...(found === undefined ? [] : found.reports)]),
        exhibits: found === undefined ? Object.freeze([]) : found.exhibits,
      }),
    );
  });
  return documents;
}

export function packetOutlineItemDocuments(
  outline: readonly PdfOutlineEntry[],
  pageCount: number,
  agendaPages: number,
  items: readonly PacketOutlineItem[],
  covers: readonly PacketCover[],
): PacketOutlineDocuments {
  const nodes = placeNodes(outline);
  const shape: PacketShape = { nodes, pageCount, coverPages: covers.map((cover) => cover.pageNumber) };

  const minutes = insideMinutes(nodes);
  const candidates = nodes.filter((node) => node.pageNumber > agendaPages && !minutes.has(node.index));
  const itemNumbers = items.map((item) => new Set(item.numbers.map(normaliseNumber).filter((number) => number !== "")));
  const goneBy = new Map<string, number>();
  for (const number of itemNumbers.flatMap((numbers) => [...numbers])) {
    goneBy.set(number, (goneBy.get(number) ?? 0) + 1);
  }

  const keyed = keysItems(candidates);
  const itemKeys = items.map((item, index) => {
    const title = normalise(item.title);
    const numbers = requireIndex(itemNumbers, index, "packet item numbers");
    const unique = new Set([...numbers].filter((number) => goneBy.get(number) === 1));
    const words = tellingWords(keyed && item.text !== "" ? normalise(`${item.title} ${item.text}`) : title);
    return { numbers, unique, title, words, identifiers: identifiersOf(item.title), listsReport: item.reportNames.length > 0 };
  });

  const bookmarkKeys = candidates.map((node) => {
    const split = splitBookmarkTitle(node.title);
    return { ...split, number: isNestedLetteredAttachment(node) ? "" : split.number, words: tellingWords(split.rest) };
  });
  const read = (byWords: ReadonlySet<number>): ReadDocuments => {
    const join = joinItems(itemKeys, bookmarkKeys, byWords);
    const matched = new Map<number, PlacedNode>(
      [...join].map(([item, candidate]) => [item, requireIndex(candidates, candidate, "packet bookmarks")]),
    );
    return documentsOf(shape, items, itemNumbers, matched, agendaPages);
  };

  const named = read(new Set());
  const held = [...named.documents.values()].flatMap((found) => [...found.reports, ...found.exhibits]);
  const standing = candidates.filter((node) => !wrapsItems(nodes, node));
  const shallowest = Math.min(...standing.map((node) => node.depth));
  const free = new Set(
    candidates.flatMap((node, index) =>
      named.itemNodes.has(node.index) ||
      node.depth > shallowest ||
      !standing.includes(node) ||
      held.some((document) => document.pages.first <= node.pageNumber && node.pageNumber <= document.pages.last)
        ? []
        : [index],
    ),
  );
  const joined = read(free);
  const referred = withReferredDocuments(shape, covers, itemNumbers, joined, agendaPages);
  const underParents = adoptLeftovers(shape, referred, leftoverBookmarks(shape, agendaPages, joined.itemNodes, referred), itemNumbers);
  const { documents, rest: orphans } = adoptByTitle(shape, underParents.documents, underParents.rest, itemKeys);
  const { sections, rest } = splitSectionDocuments(shape, orphans, itemNumbers);
  const leading = leadingDocuments(rest, documents, sections, itemKeys);
  return Object.freeze({
    documents,
    sections,
    leading: Object.freeze(leading.map((node) => documentSpan(shape, node.title, node.pageNumber, node.depth))),
    unplaced: Object.freeze(rest.filter((node) => !leading.includes(node)).map((node) => node.title)),
  });
}

function leadingDocuments(
  rest: readonly PlacedNode[],
  documents: ReadonlyMap<number, PacketItemDocuments>,
  sections: readonly PacketSectionDocuments[],
  itemKeys: readonly ItemKey[],
): readonly PlacedNode[] {
  const holders: readonly (readonly [number, PacketItemDocuments])[] = [
    ...documents,
    ...sections.map((section): readonly [number, PacketItemDocuments] => [section.firstItem, section.documents]),
  ];
  const starts = holders.flatMap(([index, found]) =>
    [...found.reports, ...found.exhibits].map((document) => ({ index, page: document.pages.first })),
  );
  if (starts.length === 0) {
    return [];
  }
  const first = Math.min(...starts.map((start) => start.page));
  const lastBefore = Math.max(...starts.filter((start) => start.page === first).map((start) => start.index));

  const earlier = itemKeys.slice(0, lastBefore + 1).filter((key) => key.listsReport || !isProceduralEntry(key.title));
  return rest.filter((node) => {
    const words = tellingWords(splitBookmarkTitle(node.title).rest);
    return node.pageNumber < first && earlier.every((key) => ![...words].some((word) => key.words.has(word)));
  });
}

interface ReadDocuments {

  readonly documents: ReadonlyMap<number, PacketItemDocuments>;

  readonly itemNodes: ReadonlySet<number>;
}

function documentsOf(
  shape: PacketShape,
  items: readonly PacketOutlineItem[],
  itemNumbers: readonly ReadonlySet<string>[],
  matched: ReadonlyMap<number, PlacedNode>,
  agendaPages: number,
): ReadDocuments {
  const { nodes } = shape;
  const itemNodes = new Set([...matched.values()].map((node) => node.index));
  const documents = new Map<number, PacketItemDocuments>();
  items.forEach((item, index) => {
    const joined = matched.get(index);
    if (joined === undefined) {
      return;
    }

    const own = splitBookmarkTitle(joined.title).number;
    const numbers = requireIndex(itemNumbers, index, "packet item numbers").has(own) ? new Set([own]) : new Set<string>();
    const node = runStartOf(nodes, joined, numbers, itemNodes, agendaPages);
    const otherItems = new Set([...itemNodes].filter((other) => other !== joined.index));
    const reportNames = new Set(item.reportNames.map(normalise));
    const itemTitle = normalise(item.title);

    const ownChildren = node.children
      .map((child) => requireIndex(nodes, child, "packet outline"))
      .filter((child) => !itemNodes.has(child.index) && child.pageNumber > agendaPages);
    const siblings = siblingDocumentsOf(nodes, node, numbers, otherItems);

    const outlined =
      siblings.length > 0 &&
      ownChildren.length > 0 &&
      ownChildren.every((child) => !numbers.has(splitBookmarkTitle(child.title).number));
    const children = [...(outlined ? [] : ownChildren), ...siblings];

    const span = (title: string, start: number, depth: number): PacketDocument => documentSpan(shape, title, start, depth);

    const named = children.filter(
      (child) => REPORT_TITLE.test(child.title) || reportNames.has(normalise(child.title)),
    );
    const titledLikeItem = children.find((child) => normalise(child.title) === itemTitle);
    const reportChildren = named.length > 0 || titledLikeItem === undefined ? named : [titledLikeItem];
    const first = children[0];
    const ownPages =
      first === undefined || node.pageNumber < first.pageNumber
        ? [span(node.title, node.pageNumber, outlined ? node.depth : node.depth + 1)]
        : [];

    const reports =
      reportChildren.length > 0 ? reportChildren.map((child) => span(child.title, child.pageNumber, child.depth)) : ownPages;
    const exhibits = [
      ...(reportChildren.length > 0 ? ownPages : []),
      ...children
        .filter((child) => !reportChildren.includes(child))
        .map((child) => span(child.title, child.pageNumber, child.depth)),
    ];
    documents.set(index, Object.freeze({ reports: Object.freeze(reports), exhibits: Object.freeze(exhibits) }));
  });
  return { documents, itemNodes };
}
