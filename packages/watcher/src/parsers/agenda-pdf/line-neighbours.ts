import { requireIndex } from "@councilalerts/shared";

import type { AgendaPdfLine } from "./lines.js";
import { isAgendaHeadingLine, isClosedText, opensSession, readAgendaLabel } from "./labels.js";

const COLUMN_TOLERANCE_FRACTION = 0.4;

export function agendaColumnTolerance(height: number): number {
  return COLUMN_TOLERANCE_FRACTION * height;
}

const WORD_SPACE_FRACTION = 0.25;

function firstWordWidth(line: AgendaPdfLine): number {
  const segment = requireIndex(line.segments, 0, "agenda line segments");
  const words = segment.text.split(" ");
  const word = requireIndex(words, 0, "agenda line words");
  const spaces = words.length - 1;
  const letters = segment.text.length - spaces;
  const lettersWidth = segment.right - segment.left - spaces * WORD_SPACE_FRACTION * line.height;
  return lettersWidth * (word.length / letters);
}

export function endsShortOf(current: AgendaPdfLine, next: AgendaPdfLine, rightMargin: number): boolean {
  return rightMargin - current.right > firstWordWidth(next) + current.height / 2;
}

export function pageRightMargin(lines: readonly AgendaPdfLine[], pageNumber: number): number {
  return Math.max(...lines.filter((line) => line.pageNumber === pageNumber).map((line) => line.right));
}

export const AGENDA_PARAGRAPH_GAP = 1.6;

export function startsParagraph(lines: readonly AgendaPdfLine[], index: number): boolean {
  const above = requireIndex(lines, index - 1, "agenda lines");
  const line = requireIndex(lines, index, "agenda lines");
  return (
    above.pageNumber !== line.pageNumber ||
    line.y - above.y > AGENDA_PARAGRAPH_GAP * Math.max(line.height, above.height)
  );
}

const RECOMMENDATION_LEAD = /\bRECOMMEND|^That the\b.*:$/i;

export function opensRecommendation(lines: readonly AgendaPdfLine[], index: number): boolean {
  const above = lines[index - 1];
  return above !== undefined && RECOMMENDATION_LEAD.test(above.text);
}

const SPEAKER_LIST_LEAD = /\bspoke\b|\be-?comments? received\b/i;

export function opensSpeakerList(lines: readonly AgendaPdfLine[], index: number): boolean {
  const above = lines[index - 1];
  return above !== undefined && SPEAKER_LIST_LEAD.test(above.text);
}

const RECOMMENDATION_HEAD = /^(?:staff\s+)?recommend/i;

export function recommendsBetween(lines: readonly AgendaPdfLine[], from: number, index: number): boolean {
  return lines.slice(from + 1, index).some((line) => RECOMMENDATION_HEAD.test(line.text));
}

export function runsOnFromParagraph(lines: readonly AgendaPdfLine[], index: number): boolean {
  const above = lines[index - 1];
  if (above === undefined) {
    return false;
  }
  const line = requireIndex(lines, index, "agenda lines");
  return (
    above.pageNumber === line.pageNumber &&
    line.y - above.y <= AGENDA_PARAGRAPH_GAP * Math.max(line.height, above.height) &&
    Math.abs(above.left - line.left) <= agendaColumnTolerance(line.height) &&
    readAgendaLabel(above) === null &&
    (!isAgendaHeadingLine(above) || runsOnFromParagraph(lines, index - 1)) &&
    !isClosedText(above.text) &&
    !endsShortOf(above, line, pageRightMargin(lines, above.pageNumber))
  );
}

export function sessionOpensBetween(lines: readonly AgendaPdfLine[], after: number, before: number): boolean {
  return lines.slice(after + 1, before).some((line) => opensSession(line));
}

const ONE_WORD = /^\S+$/;

export function titleColumn(lines: readonly AgendaPdfLine[], index: number): number | null {
  const { segments } = requireIndex(lines, index, "agenda lines");
  const label = requireIndex(segments, 0, "agenda line segments");
  const title = segments[1];
  return title !== undefined && ONE_WORD.test(label.text.trim()) ? title.left : null;
}

export function endsHere(lines: readonly AgendaPdfLine[], index: number): boolean {
  const page = requireIndex(lines, index, "agenda lines").pageNumber;
  return !lines
    .slice(index + 1)
    .some((line) => (line.pageNumber === page && readAgendaLabel(line) !== null) || opensSession(line));
}
