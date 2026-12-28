import { requireIndex } from "@councilalerts/shared";

import type { AgendaPdfLine } from "./lines.js";
import { isClosedText, isUpperCaseText, readAgendaLabel } from "./labels.js";
import type { AgendaLabel } from "./labels.js";
import { isTabbedTitle } from "./title-parts.js";
import { AGENDA_PARAGRAPH_GAP, endsShortOf } from "./line-neighbours.js";

const LEADING_DOTS = /^[.\s]+/;

const HYPHEN_BREAK = /\S-$/;

const PACKET_PAGE_REFERENCE = /\s+Page[sd]?\s+(?:\d+|\d+[A-Z]-\d+(?:\s+through\s+\d+[A-Z]-\d+)?)$/;

const PARENTHETICAL_LINE = /^\(.*\)$/;

export interface ReadTitle {

  readonly title: string;

  readonly end: number;
}

function lastWord(text: string): string {
  const words = text.trim().split(" ");
  return requireIndex(words, words.length - 1, "agenda line words");
}

function wrapsInto(
  title: string,
  current: AgendaPdfLine,
  next: AgendaPdfLine,
  tabbed: boolean,
  rightMargin: number,
  columns: readonly number[],
): boolean {
  const samePage = next.pageNumber === current.pageNumber;
  const turnsPage = next.pageNumber === current.pageNumber + 1 && columns.some((column) => Math.abs(next.left - column) <= current.height / 2);
  if (
    tabbed ||
    !(samePage || turnsPage) ||
    (samePage && next.y - current.y > AGENDA_PARAGRAPH_GAP * Math.max(current.height, next.height)) ||
    readAgendaLabel(next) !== null ||
    PARENTHETICAL_LINE.test(next.text) ||
    (isUpperCaseText(title) && isUpperCaseText(lastWord(current.text)) && !isUpperCaseText(next.text))
  ) {
    return false;
  }
  if (endsShortOf(current, next, rightMargin)) {
    const brokenByHand = opensInLowerCase(next, columns) || (DANGLING_WORD.test(current.text) && inColumn(next, columns));
    return brokenByHand && next.firstFont === current.lastFont && !isClosedText(current.text);
  }
  return next.firstFont === current.lastFont || !isClosedText(current.text);
}

const LOWER_CASE_OPENING = /^[a-z]/;

function opensInLowerCase(line: AgendaPdfLine, columns: readonly number[]): boolean {
  return LOWER_CASE_OPENING.test(line.text) && inColumn(line, columns);
}

const DANGLING_WORD = /\b(?:of|the|and|or|for|to|a|an|in|with|by|on|at|from)$/i;

function inColumn(line: AgendaPdfLine, columns: readonly number[]): boolean {
  return columns.some((column) => Math.abs(line.left - column) <= line.height / 2);
}

function titleColumns(line: AgendaPdfLine, label: AgendaLabel): readonly number[] {
  const opening = line.segments.find((segment) => segment.text.length > 0 && label.rest.startsWith(segment.text));
  if (opening !== undefined) {
    return [opening.left];
  }
  const shared = line.segments.find((segment) => segment.text.endsWith(label.rest) && segment.text.length > label.rest.length);
  if (shared === undefined) {
    return [label.left];
  }
  const into = (shared.text.length - label.rest.length) / shared.text.length;
  return [label.left, shared.left + into * (shared.right - shared.left)];
}

export function readTitle(
  lines: readonly AgendaPdfLine[],
  index: number,
  label: AgendaLabel,
  marginOf: (pageNumber: number) => number,
): ReadTitle {
  let current = requireIndex(lines, index, "agenda lines");
  let title = label.rest;
  let tabbed = label.tabbed;
  let columns = titleColumns(current, label);
  let end = index;
  const under = lines[index + 1];
  if (
    title.length === 0 &&
    under !== undefined &&
    under.pageNumber === current.pageNumber &&
    under.y - current.y <= AGENDA_PARAGRAPH_GAP * Math.max(current.height, under.height) &&
    readAgendaLabel(under) === null
  ) {
    current = under;
    title = under.text;
    tabbed = isTabbedTitle(under.segments, under.height);
    columns = [under.left];
    end = index + 1;
  }
  for (let next = lines[end + 1]; next !== undefined; next = lines[end + 1]) {
    if (!wrapsInto(title, current, next, tabbed, marginOf(current.pageNumber), columns)) {
      break;
    }

    title = HYPHEN_BREAK.test(title) ? `${title}${next.text}` : `${title} ${next.text}`;
    tabbed = isTabbedTitle(next.segments, next.height);
    columns = [next.left];
    current = next;
    end += 1;
  }
  return { title: title.replace(PACKET_PAGE_REFERENCE, "").replace(LEADING_DOTS, "").trim(), end };
}
