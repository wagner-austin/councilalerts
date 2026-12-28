import { closesItemRun } from "../../parsers/agenda-pdf/agenda-end.js";
import { namesOtherBody } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { requireIndex, requireMatchGroup } from "@councilalerts/shared";

export interface IndentedItem {

  readonly item: ParsedAgendaItem;

  readonly indent: number;
}

const PRINTED_LABEL = /^(\d{1,2}[A-Z]?\.)\s+(\S[\s\S]*)$/;

const LETTERED_LABEL = /^\d{1,2}[A-Z]\.\s/;

const RUN_IN_SENTENCE = /\s+[-–—]\s+[A-Za-z][a-z][\s\S]*$/;

const CLOSING_COLON = /\s*:$/;

const MARGIN_LEFT = /margin-left:\s*(\d+(?:\.\d+)?)em/;

export function itemIndent(style: string | undefined): number {
  const margin = style === undefined ? null : MARGIN_LEFT.exec(style);
  return margin === null ? 0 : Number(requireMatchGroup(margin, 1));
}

export function numberedByLabel(item: ParsedAgendaItem): ParsedAgendaItem {
  const label = item.number === "" ? PRINTED_LABEL.exec(item.title) : null;
  return label === null ? item : { ...item, number: requireMatchGroup(label, 1), title: requireMatchGroup(label, 2) };
}

function isItemText(line: ParsedAgendaItem): boolean {
  return line.number === "" && !LETTERED_LABEL.test(line.title) && line.attachments.length === 0;
}

interface KeptLine {
  item: ParsedAgendaItem;
  readonly indent: number;
}

interface ReadLine {
  readonly indent: number;
  readonly holder: KeptLine;
}

function enclosingNumbered(read: readonly ReadLine[], indent: number): KeptLine | undefined {
  let bound = indent;
  for (let index = read.length - 1; index >= 0; index -= 1) {
    const line = requireIndex(read, index, "read lines");
    if (line.indent < bound) {
      if (line.holder.item.number !== "") {
        return line.holder;
      }
      bound = line.indent;
    }
  }
  return undefined;
}

function enclosing(lines: readonly IndentedItem[], at: number): readonly number[] {
  const found: number[] = [];
  let bound = requireIndex(lines, at, "indented lines").indent;
  for (let index = at - 1; index >= 0; index -= 1) {
    const indent = requireIndex(lines, index, "indented lines").indent;
    if (indent < bound) {
      found.push(index);
      bound = indent;
    }
  }
  return found;
}

function isHeading(lines: readonly IndentedItem[], at: number): boolean {
  const { item, indent } = requireIndex(lines, at, "indented lines");
  if (item.number !== "" || item.attachments.length > 0) {
    return false;
  }
  const after = lines.slice(at + 1);
  const end = after.findIndex((later) => later.indent <= indent);
  return (end === -1 ? after : after.slice(0, end)).some((later) => later.item.number !== "");
}

function sectionName(title: string): string {
  return title.replace(RUN_IN_SENTENCE, "").replace(CLOSING_COLON, "");
}

export function foldIndentedItems(items: readonly IndentedItem[], otherBodyNames: readonly string[]): readonly ParsedAgendaItem[] {
  const kept: KeptLine[] = [];
  const read: ReadLine[] = [];
  items.forEach(({ item, indent }) => {
    if (isItemText(item) && closesItemRun(item.title)) {
      return;
    }
    const owner = isItemText(item) ? enclosingNumbered(read, indent) : undefined;
    if (owner !== undefined) {
      const line = item.description === null ? item.title : `${item.title} ${item.description}`;
      const description = owner.item.description === null ? line : `${owner.item.description} ${line}`;
      owner.item = { ...owner.item, description };
      read.push({ indent, holder: owner });
      return;
    }
    const line: KeptLine = { item: numberedByLabel(item), indent };
    kept.push(line);
    read.push({ indent, holder: line });
  });
  const headings = new Set(kept.flatMap((_, at) => (isHeading(kept, at) ? [at] : [])));
  return kept.flatMap(({ item }, at) => {
    if (headings.has(at)) {
      return [];
    }
    const outermost = enclosing(kept, at).filter((index) => headings.has(index)).at(-1);
    const section =
      outermost === undefined || namesOtherBody(item.section ?? "", otherBodyNames)
        ? item.section
        : sectionName(requireIndex(kept, outermost, "indented lines").item.title);
    return [Object.freeze({ ...item, section })];
  });
}
