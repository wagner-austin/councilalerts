import { isAdjournment } from "./entries.js";
import {
  adjournsStudySession,
  isAgendaHeadingLine,
  opensSession,
  readAgendaLabel,
} from "./labels.js";
import type { AgendaPdfLine } from "./lines.js";

const POSTING_AFFIDAVIT = /^(?:posting affidavit|affidavit of posting)\b/i;

const MEETING_PLACE = /^(?:meeting\s+)?(?:location|place)\s*:/i;

export function namesMeetingPlace(text: string): boolean {
  return MEETING_PLACE.test(text);
}

const PUBLIC_NOTICE = /^NOTICE TO THE PUBLIC\b/i;

export function headsPublicNotice(text: string): boolean {
  return PUBLIC_NOTICE.test(text);
}

const RECORDED_ACT = /^(?:it\s+was\s+moved\b|(?:ayes|noes|nays|absent|abstain(?:ed|ing|s)?|present|attest)\s*:)/i;

export function recordsAct(text: string): boolean {
  return RECORDED_ACT.test(text);
}

const ITEM_RUN_END = /^\W*(?:END OF\b|ACTION: MOVE AFFIRMATIVE ACTION OF THE CONSENT CALENDAR\b)/i;

export function closesItemRun(text: string): boolean {
  return ITEM_RUN_END.test(text);
}

const ACCESSIBILITY_NOTICE = /^(?:in compliance with|it is the city['’]s intention to comply with) the americans with disabilities act\b/i;

export function opensAccessibilityNotice(text: string): boolean {
  return ACCESSIBILITY_NOTICE.test(text);
}

const ACCESSIBILITY_HEADING = /^(?:ADA ACCOMMODATIONS?|AMERICANS WITH DISABILITIES ACT)$|^PURSUANT TO THE AMERICANS WITH DISABILITIES ACT\b/i;

export function headsAccessibilityNotice(text: string): boolean {
  return ACCESSIBILITY_HEADING.test(text);
}

const LOWER_CASE_WORD = /\b[a-z][a-z]{3,}\b/;

function isTitleCaseLine(line: AgendaPdfLine): boolean {
  return line.links.length === 0 && !LOWER_CASE_WORD.test(line.text);
}

export function findAgendaEnd(pageLines: readonly AgendaPdfLine[]): number | null {
  let end: number | null = null;
  let labelled = false;
  pageLines.forEach((line, index) => {
    const label = readAgendaLabel(line);
    if (label !== null) {
      labelled = true;
      end = isAdjournment(label.rest) && !adjournsStudySession(pageLines, index, label.rest) ? index : null;
      return;
    }
    if (labelled && POSTING_AFFIDAVIT.test(line.text)) {
      end = index;
      return;
    }

    if ((isAgendaHeadingLine(line) || isTitleCaseLine(line)) && isAdjournment(line.text)) {
      end = index;
    } else if (opensSession(line)) {
      end = null;
    }
  });
  return end;
}
