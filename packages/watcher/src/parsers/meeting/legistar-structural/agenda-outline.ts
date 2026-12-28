import { isProceduralEntry } from "../../agenda-pdf/entries.js";
import type { LegistarEventItem } from "../../../clients/legistar/types.js";

import { extendsLabel, isLevelOrAbove, labelCounts } from "./agenda-labels.js";
import {
  agendaRows,
  closingIndex,
  HeadingRank,
  openingIndex,
  RowKind,
  type AgendaRow,
  type PrintedRow,
} from "./agenda-rows.js";

export interface LegistarAgendaEntry {

  readonly row: LegistarEventItem;

  readonly title: string;

  readonly section: string | null;

  readonly description: string | null;
}

interface Container {
  readonly label: string;
  readonly title: string;
}

interface HeadingSection {
  readonly title: string;
  readonly rank: HeadingRank;
}

interface OpenEntry {
  readonly row: LegistarEventItem;
  readonly title: string;
  readonly section: string | null;
  readonly description: string[];
}

export function readLegistarAgenda(rows: readonly LegistarEventItem[]): readonly LegistarAgendaEntry[] {
  const printed = agendaRows(rows);
  const opening = openingIndex(printed);
  const closing = closingIndex(printed, opening);
  const reader = new OutlineReader(printed);
  for (const row of printed) {
    reader.read(row, row.index < opening, row.index > closing);
  }
  return reader.entries();
}

class OutlineReader {
  private readonly stack: Container[] = [];
  private heading: HeadingSection | null = null;
  private open: OpenEntry | null = null;
  private readonly items: OpenEntry[] = [];

  constructor(private readonly rows: readonly PrintedRow[]) {}

  read(row: PrintedRow, masthead: boolean, trailer: boolean): void {
    if (row.kind === RowKind.Entry) {
      this.readEntry(row);
      return;
    }
    if (trailer) {
      return;
    }
    if (row.kind === RowKind.Heading && this.isSubHeading(row)) {
      this.openHeading(row);
      return;
    }
    if (masthead) {
      return;
    }
    if (row.kind === RowKind.Heading && row.rank === HeadingRank.Major) {
      this.stack.length = 0;
      this.heading = null;
      this.emit(row.row, row.heading, null, row.rest);
      return;
    }
    if (this.open !== null) {
      this.open.description.push(row.text);
    }
  }

  entries(): readonly LegistarAgendaEntry[] {
    return this.items.map((entry) => ({
      row: entry.row,
      title: entry.title,
      section: entry.section,
      description: entry.description.length === 0 ? null : entry.description.join(" "),
    }));
  }

  private readEntry(row: PrintedRow): void {
    if (row.label !== null) {
      this.closeFor(row.label);
      if (row.row.matterId === null && this.isContainer(row.label, row.index)) {
        this.stack.push({ label: row.label, title: row.text });
        this.heading = null;
        this.open = null;
        return;
      }
    }
    this.emit(row.row, row.text === "" ? "(no title)" : row.text, this.section(), row.rest);
  }

  private closeFor(label: string): void {
    let open = this.stack.length;
    for (const [depth, container] of [...this.stack.entries()].reverse()) {
      if (extendsLabel(container.label, label)) {
        open = depth + 1;
        break;
      }
      if (isLevelOrAbove(label, container.label)) {
        open = depth;
      }
    }
    this.stack.length = open;
  }

  private isContainer(label: string, index: number): boolean {
    const next = this.rows
      .slice(index + 1)
      .find((row) => row.kind === RowKind.Entry || (row.kind === RowKind.Heading && !this.isSubHeading(row)));
    if (next === undefined || next.kind !== RowKind.Entry) {
      return false;
    }
    if (next.label === null || extendsLabel(label, next.label)) {
      return true;
    }
    const nextLabel = next.label;
    const open = this.stack.some((container) => isLevelOrAbove(nextLabel, container.label) || extendsLabel(container.label, nextLabel));
    return !isLevelOrAbove(nextLabel, label) && !open;
  }

  private isSubHeading(row: PrintedRow): boolean {
    return !isProceduralEntry(row.heading) && this.headsEntries(row);
  }

  private headsEntries(row: PrintedRow): boolean {
    const after = this.rows.slice(row.index + 1);
    const next = row.rank === HeadingRank.Major ? after.find((candidate) => candidate.kind !== RowKind.Text) : after[0];
    if (next === undefined) {
      return false;
    }
    if (next.kind === RowKind.Entry) {
      return next.label === null || !this.runsIntoSection(next.label, next.index);
    }
    return row.rank === HeadingRank.Major && next.kind === RowKind.Heading && next.rank === HeadingRank.Minor && this.headsEntries(next);
  }

  private runsIntoSection(label: string, index: number): boolean {
    return labelCounts(label).some(({ family, value }) => {
      let last = value;
      for (const row of this.rows.slice(index + 1)) {
        const later = row.label;
        if (later === null) {
          continue;
        }
        const count = labelCounts(later).find((candidate) => candidate.family === family);
        if (count === undefined) {
          continue;
        }
        if (count.value <= last) {
          return false;
        }
        if (this.isLabelPath(later, row.index)) {
          return true;
        }
        last = count.value;
      }
      return false;
    });
  }

  private isLabelPath(label: string, index: number): boolean {
    return this.rows.slice(index + 1).some((row) => row.label !== null && extendsLabel(label, row.label));
  }

  private openHeading(row: AgendaRow): void {
    this.open = null;
    if (this.stack.length > 0 || (this.heading !== null && row.rank < this.heading.rank)) {
      return;
    }
    this.heading = { title: row.heading, rank: row.rank };
  }

  private section(): string | null {
    const container = this.stack[this.stack.length - 1];
    if (container !== undefined) {
      return container.title;
    }
    return this.heading === null ? null : this.heading.title;
  }

  private emit(row: LegistarEventItem, title: string, section: string | null, rest: string | null): void {
    const entry: OpenEntry = { row, title, section, description: rest === null ? [] : [rest] };
    this.items.push(entry);
    this.open = entry;
  }
}
