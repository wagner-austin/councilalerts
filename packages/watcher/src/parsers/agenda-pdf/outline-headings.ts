import { requireIndex } from "@councilalerts/shared";

import type { AgendaPdfLine } from "./lines.js";
import { isProceduralEntry } from "./entries.js";
import { isAgendaHeading } from "./labels.js";
import { AGENDA_PARAGRAPH_GAP, agendaColumnTolerance } from "./line-neighbours.js";
import { opensAtClockTime } from "./start-time.js";

const HEADING_CONNECTIVE_GAP = 3.2;

const HEADING_CONNECTIVE = /\b(?:AND|OR|OF|AS|TO|THE|FOR|WITH|IN)$|:$/;

const CLOSED_BY_COLON = /:$/;

const RUN_IN_LABEL = /^([^:]+):\s+\S/;

function opensOnLabel(text: string): boolean {
  const label = RUN_IN_LABEL.exec(text)?.[1];
  return label !== undefined && isAgendaHeading(label);
}

export interface OutlineHeading {

  readonly start: number;

  end: number;

  text: string;

  readonly left: number;
}

export function recordHeading(lines: readonly AgendaPdfLine[], headings: OutlineHeading[], index: number): void {
  const line = requireIndex(lines, index, "agenda lines");
  const continued = continuedHeading(lines, headings, index);
  if (continued !== null) {
    continued.end = index;
    continued.text = `${continued.text} ${line.text}`;
    return;
  }
  headings.push({ start: index, end: index, text: line.text, left: line.left });
}

function continuedHeading(
  lines: readonly AgendaPdfLine[],
  headings: readonly OutlineHeading[],
  index: number,
): OutlineHeading | null {
  const previous = headings[headings.length - 1];
  if (previous === undefined || previous.end !== index - 1) {
    return null;
  }
  const line = requireIndex(lines, index, "agenda lines");
  const above = requireIndex(lines, previous.end, "agenda lines");
  if (
    CLOSED_BY_COLON.test(previous.text) &&
    (isProceduralEntry(line.text) || CLOSED_BY_COLON.test(line.text) || opensOnLabel(line.text) || opensAtClockTime(line.text))
  ) {
    return null;
  }
  const gapLimit = HEADING_CONNECTIVE.test(previous.text)
    ? HEADING_CONNECTIVE_GAP
    : AGENDA_PARAGRAPH_GAP;
  const continues =
    above.pageNumber === line.pageNumber &&
    line.y - above.y <= gapLimit * Math.max(line.height, above.height) &&
    Math.abs(above.left - line.left) <= agendaColumnTolerance(line.height);
  return continues ? previous : null;
}

export function headingBetween(
  headings: readonly OutlineHeading[],
  after: number,
  before: number,
  column: number,
  tolerance: number,
): boolean {
  return headings.some(
    (heading) =>
      heading.start > after && heading.start < before && heading.left <= column + tolerance,
  );
}

export function absorbWrappedHeading(lines: readonly AgendaPdfLine[], headings: OutlineHeading[], index: number): number {
  let last = index;
  for (let next = index + 1; next < lines.length; next += 1) {
    const line = requireIndex(lines, next, "agenda lines");
    if (!isAgendaHeading(line.text) || continuedHeading(lines, headings, next) === null) {
      break;
    }
    recordHeading(lines, headings, next);
    last = next;
  }
  return last;
}
