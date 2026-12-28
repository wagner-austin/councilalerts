import { closesItemRun } from "../../agenda-pdf/agenda-end.js";
import { isAgendaHeading, isClosedText } from "../../agenda-pdf/labels.js";
import type { LegistarEventItem } from "../../../clients/legistar/types.js";
import { requireMatchGroup } from "@councilalerts/shared";
import { collapseWhitespace } from "../../../clients/printed-text.js";

export enum RowKind {
  Entry = "entry",
  Heading = "heading",
  Text = "text",
}

export enum HeadingRank {
  Minor = 1,
  Major = 2,
}

export interface AgendaRow {
  readonly row: LegistarEventItem;
  readonly kind: RowKind;

  readonly label: string | null;

  readonly text: string;

  readonly heading: string;

  readonly rest: string | null;
  readonly rank: HeadingRank;
}

export interface PrintedRow extends AgendaRow {
  readonly index: number;
}

interface SequencedRow {
  readonly row: LegistarEventItem;
  readonly sequence: number;
}

interface HeadingSplit {
  readonly heading: string;
  readonly rest: string | null;
}

const PAGE_BREAK = /^\W*page\s*break\W*$/i;

const TIME_BANNER = /^\d{1,2}:\d{2}\s*[AP]\.?\s*M\.?\s*[-–—]/i;

const CALL_TO_ORDER = /CALL TO ORDER/i;

const ROLL_CALL = /ROLL CALL/i;

const ADJOURNMENT = /\bADJOURN(?:MENT)?\b/i;

const CAPITALS_WORD = /^[^a-z]*$/;

const CAPITAL_START = /^[A-Z]/;

const HEADING_MIN_WORDS = 2;

const TITLE_LABEL = /^(\d{1,2}\.|[A-Z]\.)\s+(.+)$/;

const HEADING_TAIL = /[\s\-–—:]+$/;

export function readRow(row: LegistarEventItem): AgendaRow {
  const trimmed = row.agendaNumber === null ? "" : row.agendaNumber.trim().replace(/^\*+\s*/, "");
  const text = row.title === null ? "" : collapseWhitespace(row.title);
  if (trimmed !== "" || row.matterId !== null) {
    return { row, kind: RowKind.Entry, label: trimmed === "" ? null : trimmed, text, heading: text, rest: null, rank: HeadingRank.Major };
  }
  const titled = TITLE_LABEL.exec(text);
  const typed = titled === null ? null : splitHeading(requireMatchGroup(titled, 2));
  if (titled !== null && typed !== null) {
    const label = requireMatchGroup(titled, 1);
    const title = `${label} ${typed.heading}`;
    return { row, kind: RowKind.Entry, label, text: title, heading: title, rest: typed.rest, rank: HeadingRank.Major };
  }
  const split = splitHeading(text);
  if (split !== null) {
    return { row, kind: RowKind.Heading, label: null, text, heading: split.heading, rest: split.rest, rank: HeadingRank.Major };
  }
  const kind = CAPITAL_START.test(text) && !isClosedText(text) ? RowKind.Heading : RowKind.Text;
  return { row, kind, label: null, text, heading: text, rest: null, rank: HeadingRank.Minor };
}

function splitHeading(text: string): HeadingSplit | null {
  if (isAgendaHeading(text)) {
    return { heading: text, rest: null };
  }
  const words = text.split(" ");
  const lead = words.findIndex((word) => !CAPITALS_WORD.test(word));
  const heading = words.slice(0, Math.max(lead, 0)).join(" ").replace(HEADING_TAIL, "");
  return lead >= HEADING_MIN_WORDS && isAgendaHeading(heading) ? { heading, rest: words.slice(lead).join(" ") } : null;
}

function isPrinted(row: AgendaRow): boolean {
  if (row.kind === RowKind.Entry) {
    return true;
  }
  return /[A-Za-z0-9]/.test(row.text) && !PAGE_BREAK.test(row.text) && !closesItemRun(row.text) && !TIME_BANNER.test(row.text);
}

export function agendaRows(rows: readonly LegistarEventItem[]): readonly PrintedRow[] {
  const sequenced: SequencedRow[] = [];
  for (const row of rows) {
    if (row.agendaSequence !== null) {
      sequenced.push({ row, sequence: row.agendaSequence });
    }
  }
  const matters = new Set(sequenced.map(({ row }) => row.matterId));
  const minutesOnly = rows.filter((row) => row.agendaSequence === null && row.matterId !== null && !matters.has(row.matterId));
  const ordered = [
    ...sequenced.sort((a, b) => a.sequence - b.sequence || a.row.eventItemId - b.row.eventItemId).map(({ row }) => row),
    ...[...minutesOnly].sort((a, b) => a.eventItemId - b.eventItemId),
  ];
  return ordered
    .map(readRow)
    .filter(isPrinted)
    .map((row, index) => ({ ...row, index }));
}

export function openingIndex(rows: readonly PrintedRow[]): number {
  const called = rows.find((row) => row.kind !== RowKind.Text && CALL_TO_ORDER.test(row.heading));
  if (called !== undefined) {
    return called.index;
  }
  const rolled = rows.find((row) => row.kind !== RowKind.Text && ROLL_CALL.test(row.heading));
  return rolled === undefined ? 0 : rolled.index;
}

export function closingIndex(rows: readonly PrintedRow[], opening: number): number {
  const closing = [...rows]
    .reverse()
    .find((row) => row.index >= opening && row.kind !== RowKind.Text && row.row.matterId === null && ADJOURNMENT.test(row.heading));
  return closing === undefined ? rows.length - 1 : closing.index;
}
