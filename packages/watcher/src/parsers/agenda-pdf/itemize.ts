import { requireIndex } from "@councilalerts/shared";

import { readTitle } from "./item-titles.js";
import type { ReadTitle } from "./item-titles.js";
import type { AgendaPdfLine } from "./lines.js";
import { callsToOrder, isProceduralEntry, namesBusinessToFollow, openingEntry } from "./entries.js";
import {
  closesItemRun,
  headsAccessibilityNotice,
  headsPublicNotice,
  namesMeetingPlace,
  opensAccessibilityNotice,
  recordsAct,
} from "./agenda-end.js";
import { closedSessionMatters } from "./closed-session-matters.js";
import { agendaColumnTolerance, startsParagraph } from "./line-neighbours.js";
import type { OutlineHeading } from "./outline-headings.js";
import { walkAgendaOutline } from "./outline.js";
import type { OutlineNode } from "./outline.js";
import { sectionName } from "./run-in-heading.js";
import { typeSize } from "./type-size.js";

export interface AgendaPdfItem {

  readonly number: string;

  readonly title: string;

  readonly section: string | null;

  readonly sectionNumber: string | null;

  readonly description: string | null;

  readonly firstLine: number;

  readonly titleLastLine: number;

  readonly lastLine: number;
}

interface ItemColumn {

  readonly left: number;

  readonly em: number;

  readonly type: number;
}

function itemColumn(
  tops: readonly OutlineNode[],
  opening: OutlineHeading | undefined,
  start: number,
  lines: readonly AgendaPdfLine[],
): ItemColumn {
  const opened = tops.filter((node) => node.lineIndex >= start);
  const leftmost = (opened.length > 0 ? opened : tops).reduce<OutlineNode | undefined>(
    (best, node) => (best === undefined || node.label.left < best.label.left ? node : best),
    undefined,
  );
  if (leftmost !== undefined) {
    const label = leftmost.label;
    return { left: label.left, em: label.height, type: typeSize(label.height, requireIndex(lines, leftmost.lineIndex, "agenda lines")) };
  }
  if (opening !== undefined) {
    const line = requireIndex(lines, opening.start, "agenda lines");
    return { left: opening.left, em: line.height, type: typeSize(line.height, line) };
  }
  const margin = lines.reduce<AgendaPdfLine | undefined>(
    (best, line) => (best === undefined || line.left < best.left ? line : best),
    undefined,
  );
  return margin === undefined ? { left: 0, em: 0, type: 0 } : { left: margin.left, em: margin.height, type: typeSize(margin.height, margin) };
}

function rightMarginReader(lines: readonly AgendaPdfLine[]): (pageNumber: number) => number {
  const margins = new Map<number, number>();
  return (pageNumber: number): number => {
    const known = margins.get(pageNumber);
    if (known !== undefined) {
      return known;
    }
    const margin = Math.max(
      ...lines.filter((line) => line.pageNumber === pageNumber).map((line) => line.right),
    );
    margins.set(pageNumber, margin);
    return margin;
  };
}

const FINE_PRINT_SHARE = 0.75;

const CENTERED_HEADING_MAX_WIDTH_SHARE = 0.6;

function isCentered(lines: readonly AgendaPdfLine[], heading: OutlineHeading): boolean {
  return lines.slice(heading.start, heading.end + 1).every(
    (line) =>
      Math.abs((line.left + line.right) / 2 - line.pageWidth / 2) <= line.height &&
      line.right - line.left <= CENTERED_HEADING_MAX_WIDTH_SHARE * line.pageWidth,
  );
}

interface Entry {
  readonly number: string;
  readonly title: string;
  readonly section: string | null;
  readonly sectionNumber: string | null;
  readonly firstLine: number;
  readonly titleEnd: number;
}

function countsOnFrom(tops: readonly OutlineNode[], earlier: OutlineNode, node: OutlineNode): boolean {
  const between = tops.filter(
    (other) =>
      other.lineIndex > earlier.lineIndex && other.lineIndex < node.lineIndex && other.label.family === node.label.family,
  );
  return earlier.label.family === node.label.family && node.label.value - earlier.label.value === between.length + 1;
}

function headingSections(
  tops: readonly OutlineNode[],
  headings: readonly OutlineHeading[],
): ReadonlyMap<OutlineNode, OutlineHeading> {
  const sections = new Map<OutlineNode, OutlineHeading>();
  for (const node of tops) {
    const above = headings.filter(
      (heading) => heading.end < node.lineIndex && !isProceduralEntry(heading.text) && !headsPublicNotice(heading.text),
    );
    const nearest = above[above.length - 1];

    if (nearest === undefined || closesItemRun(nearest.text)) {
      continue;
    }
    const interrupted = tops.some(
      (other) =>
        other.lineIndex > nearest.end &&
        other.lineIndex < node.lineIndex &&
        !countsOnFrom(tops, other, node) &&
        other.label.left < node.label.left - agendaColumnTolerance(node.label.height),
    );
    if (!interrupted) {
      sections.set(node, nearest);
    }
  }
  return sections;
}

interface IndentedEntry {
  readonly entry: Entry;
  readonly under: OutlineHeading;
}

function indentedEntries(
  lines: readonly AgendaPdfLine[],
  headings: readonly OutlineHeading[],
  columnHeadings: readonly OutlineHeading[],
  column: ItemColumn,
  opened: number,
): readonly IndentedEntry[] {
  const found: IndentedEntry[] = [];
  for (const heading of headings) {
    if (
      heading.start < opened ||
      heading.left <= column.left + column.em ||
      isCentered(lines, heading) ||
      !startsParagraph(lines, heading.start)
    ) {
      continue;
    }
    const above = columnHeadings.filter((candidate) => candidate.end < heading.start);
    const under = above[above.length - 1];
    if (under === undefined || isProceduralEntry(under.text)) {
      continue;
    }
    found.push({
      under,
      entry: { number: "", title: heading.text, section: under.text, sectionNumber: null, firstLine: heading.start, titleEnd: heading.end },
    });
  }
  return found;
}

function businessListStart(lines: readonly AgendaPdfLine[]): number {
  let paragraph = "";
  for (const [index, line] of lines.entries()) {
    paragraph = index === 0 || startsParagraph(lines, index) ? line.text : `${paragraph} ${line.text}`;
    if (namesBusinessToFollow(paragraph)) {
      return index + 1;
    }
  }
  return Number.POSITIVE_INFINITY;
}

export function itemizeAgendaLines(lines: readonly AgendaPdfLine[]): readonly AgendaPdfItem[] {
  const marginOf = rightMarginReader(lines);
  const titles = new Map<OutlineNode, ReadTitle>();
  const titleOf = (node: OutlineNode): ReadTitle => {
    const known = titles.get(node);
    if (known !== undefined) {
      return known;
    }
    const read = readTitle(lines, node.lineIndex, node.label, marginOf);
    titles.set(node, read);
    return read;
  };
  const outline = walkAgendaOutline(lines, (node) => titleOf(node).title);
  const tops = outline.nodes.filter((node) => node.parent === null);
  const outlineAgenda = tops.some((node) => node.children.length > 0);
  const opener = openingEntry([...outline.headings.map((heading) => heading.text), ...outline.nodes.map((node) => node.label.rest)]);
  const opening = outline.headings.find((heading) => opener.test(heading.text));
  const openingNode = outline.nodes.find((node) => opener.test(node.label.rest));

  const called = lines.findIndex((line, index) => callsToOrder(line.text) && (index === 0 || startsParagraph(lines, index)));
  const start = Math.min(
    opening === undefined ? Number.POSITIVE_INFINITY : opening.start,
    openingNode === undefined ? Number.POSITIVE_INFINITY : openingNode.lineIndex,
    called === -1 ? Number.POSITIVE_INFINITY : called,
  );
  const column = itemColumn(tops, opening, start, lines);
  const columnHeadings = outline.headings.filter((heading) => {
    const line = requireIndex(lines, heading.start, "agenda lines");
    return heading.left <= column.left + column.em && typeSize(line.height, line) >= FINE_PRINT_SHARE * column.type;
  });

  const sectionHeadings = outline.headings.filter(
    (heading) => columnHeadings.includes(heading) || (heading.start > 0 && isCentered(lines, heading)),
  );

  const listed = Number.isFinite(start) ? Number.POSITIVE_INFINITY : businessListStart(lines);
  const opened = Number.isFinite(start) ? start : Number.isFinite(listed) || tops.length === 0 ? listed : 0;
  const sections = outlineAgenda
    ? new Map<OutlineNode, OutlineHeading>()
    : headingSections(
      tops,
      sectionHeadings.filter((heading) => heading.start >= opened || !Number.isFinite(listed)),
    );
  const filedUnder = new Set(sections.values());

  for (const node of outline.nodes) {
    const first = node.children[0];
    if (first === undefined) {
      continue;
    }
    for (const heading of columnHeadings) {
      if (heading.start > node.lineIndex && heading.end < first.lineIndex) {
        filedUnder.add(heading);
      }
    }
  }
  const labelKey = (node: OutlineNode): string => `${node.label.family} ${node.label.printed}`;
  const printedAfterOpening = new Set(tops.filter((node) => node.lineIndex >= opened).map(labelKey));

  const noticeHeadings = new Set(
    tops.flatMap((node) => {
      const heading = sections.get(node);
      return node.lineIndex < opened && heading !== undefined && isCentered(lines, heading) && printedAfterOpening.has(labelKey(node))
        ? [heading]
        : [];
    }),
  );
  const entries: Entry[] = [];
  for (const node of outline.nodes) {

    const heading = sections.get(node);
    if (
      node.children.length > 0 ||
      (node.lineIndex < opened &&
        (Math.abs(node.label.left - column.left) > column.em ||
          (openingNode !== undefined && node.parent === null && node.label.family !== openingNode.label.family) ||
          (node.parent === null &&
            (heading === undefined ? printedAfterOpening.has(labelKey(node)) : noticeHeadings.has(heading)))))
    ) {
      continue;
    }
    const read = titleOf(node);

    const parent = node.parent;
    const section =
      parent === null ? sections.get(node)?.text ?? null : sectionName(parent.label, titleOf(parent).title) ?? titleOf(parent).title;
    entries.push({
      number: node.label.printed,
      title: read.title,
      section,
      sectionNumber: node.parent === null ? null : node.parent.label.printed,
      firstLine: node.lineIndex,
      titleEnd: read.end,
    });
  }
  const indented = tops.length === 0 ? indentedEntries(lines, outline.headings, columnHeadings, column, opened) : [];
  for (const { entry, under } of indented) {
    entries.push(entry);
    filedUnder.add(under);
  }
  for (const heading of columnHeadings) {

    if (
      heading.start >= opened &&
      !filedUnder.has(heading) &&
      !namesMeetingPlace(heading.text) &&
      !headsPublicNotice(heading.text) &&
      !headsAccessibilityNotice(heading.text) &&
      !closesItemRun(heading.text) &&
      !recordsAct(heading.text)
    ) {
      entries.push({ number: "", title: heading.text, section: null, sectionNumber: null, firstLine: heading.start, titleEnd: heading.end });
    }
  }

  const matters = entries.length === 0 ? closedSessionMatters(lines.slice(0, outline.lastLine + 1)) : [];
  for (const matter of matters) {
    entries.push({ number: "", title: matter.title, section: null, sectionNumber: null, firstLine: matter.firstLine, titleEnd: matter.titleEnd });
  }
  entries.sort((a, b) => a.firstLine - b.firstLine);

  const boundaries = [
    ...outline.nodes.map((node) => node.lineIndex),
    ...sectionHeadings.map((heading) => heading.start),
    ...indented.map(({ entry }) => entry.firstLine),
    ...matters.map((matter) => matter.firstLine),
    ...lines.flatMap((line, index) => (index > 0 && startsParagraph(lines, index) && opensAccessibilityNotice(line.text) ? [index] : [])),
    outline.lastLine + 1,
  ];
  return entries.map((entry) => {

    const after = boundaries.filter((boundary) => boundary > entry.titleEnd);
    const next = after.length === 0 ? entry.titleEnd + 1 : Math.min(...after);
    const body = lines.slice(entry.titleEnd + 1, next).map((line) => line.text);
    return {
      number: entry.number,
      title: entry.title,
      section: entry.section,
      sectionNumber: entry.sectionNumber,
      description: body.length === 0 ? null : body.join(" "),
      firstLine: entry.firstLine,
      titleLastLine: entry.titleEnd,
      lastLine: Math.max(entry.titleEnd, next - 1),
    };
  });
}
