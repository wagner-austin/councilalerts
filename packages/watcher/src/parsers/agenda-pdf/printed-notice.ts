import type { ParsedAgendaItem, PrintedMeetingEvidence } from "@councilalerts/civic-sources";
import {
  MeetingType,
  extractIsoDates,
  isWrappedProseLine,
  meetingTypeNamed,
  recordedMinutesSittings,
} from "@councilalerts/civic-sources";
import { requireIndex } from "@councilalerts/shared";

export interface PrintedAgenda {

  readonly items: readonly ParsedAgendaItem[];

  readonly notice: MeetingType | null;

  readonly sitting: MeetingType | null;

  readonly date: string | null;

  readonly unplaced: readonly string[] | null;
}

export const NO_PRINTED_AGENDA: PrintedAgenda = Object.freeze({
  items: Object.freeze([]),
  notice: null,
  sitting: null,
  date: null,
  unplaced: null,
});

const NOTICE_HEADING_WINDOW = 8;

const NOTICE_HEADING = /^(?:NOTICE|ORDER) OF\b/i;

const NOTICE_STATEMENT = /\bmeetings? (?:is|are|has been|have been) cancell?ed\b/i;

const CANCELLATION_HEADING = /^\S+ OF CANCELL?ATION$/i;

const NOTICE_TYPES: ReadonlySet<MeetingType> = new Set([
  MeetingType.Cancelled,
  MeetingType.Adjourned,
  MeetingType.Continuance,
]);

export function readPrintedNotice(lines: readonly string[]): MeetingType | null {
  for (const line of lines.slice(0, NOTICE_HEADING_WINDOW)) {
    const text = line.trim();
    if (NOTICE_STATEMENT.test(text) || CANCELLATION_HEADING.test(text)) {
      return MeetingType.Cancelled;
    }
    if (!NOTICE_HEADING.test(text)) {
      continue;
    }
    const named = meetingTypeNamed(text);
    return named !== null && NOTICE_TYPES.has(named) ? named : null;
  }
  return null;
}

const SITTING_HEADING_WINDOW = 40;

const SITTING_HEADING = /^(?:special|regular|adjourned(?:\s+regular)?|emergency)\s+(?:city\s+council\s+)?meeting(?!\s+minutes\b)(?![a-z])/i;

const REGULAR_HEADING = /^regular\b/i;

const MINUTES_PRINT_HEADING =
  /^(?:(?:action|draft|approved|official|summary|meeting)\s+)?minutes\b|^(?:(?:city\s+council|regular|special|adjourned(?:\s+regular)?|emergency|closed\s+session|study\s+session)\s+){1,3}(?:meeting\s+)?minutes$/i;

export function readPrintedSitting(lines: readonly string[]): MeetingType | null {
  const opening = lines.slice(0, SITTING_HEADING_WINDOW).map((line) => line.trim());
  const headings: string[] = [];
  for (let i = 0; i < opening.length; i++) {
    const text = requireIndex(opening, i, "printed sitting line");
    if (!SITTING_HEADING.test(text)) continue;
    const prev = i > 0 ? opening[i - 1] : undefined;
    if (isWrappedProseLine(prev, text)) continue;
    headings.push(text);
  }
  const [first] = headings;
  if (first !== undefined) {
    return headings.some((text) => REGULAR_HEADING.test(text)) ? MeetingType.Regular : meetingTypeNamed(first);
  }
  if (!opening.slice(0, NOTICE_HEADING_WINDOW).some((line) => MINUTES_PRINT_HEADING.test(line))) {
    return null;
  }
  const openingSittings = recordedMinutesSittings([{ pageNumber: 1, content: opening.join("\n") }]);
  const sittings =
    lines.length > SITTING_HEADING_WINDOW &&
    openingSittings.every((s) => s === MeetingType.ClosedSession || s === MeetingType.StudySession)
      ? recordedMinutesSittings([{ pageNumber: 1, content: lines.join("\n") }])
      : openingSittings;
  if (sittings.includes(MeetingType.Regular)) {
    return MeetingType.Regular;
  }
  if (sittings.length === 1) {
    return requireIndex(sittings, 0, "recordedMinutesSittings");
  }
  return sittings.find((sitting) => sitting !== MeetingType.ClosedSession) ?? null;
}

export function readPrintedDate(lines: readonly string[]): string | null {
  for (const line of lines.slice(0, SITTING_HEADING_WINDOW)) {
    const [first] = extractIsoDates(line);
    if (first !== undefined) {
      return first;
    }
  }
  return null;
}

export function printedMeetingEvidence(
  printed: Pick<PrintedAgenda, "items" | "notice" | "sitting">,
): PrintedMeetingEvidence {
  return Object.freeze({
    notice: printed.notice !== null && printed.items.length === 0 ? printed.notice : null,
    sitting: printed.sitting,
  });
}
