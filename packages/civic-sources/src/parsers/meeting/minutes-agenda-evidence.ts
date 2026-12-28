import { requireIndex } from "@councilalerts/shared";
import type { MinutesContentPage } from "./minutes-content.js";

export interface MeetingAgendaEvidence {

  readonly itemTitles: readonly string[];

  readonly agendaPages: readonly string[];

  readonly startTime: string | null;

  readonly startTimes?: readonly string[];
}

export interface ExclusiveAgendaMatches {
  readonly anchors: number;
  readonly cases: number;

  readonly maxAnchorWords: number;

  readonly totalBusinessPhrases: number;
}

export const MAX_AGENDA_OUTLINE_PAGES = 6;

export const MAX_LITIGATION_AGENDA_PAGE = 20;

export const LITIGATION_AGENDA_PAGE_HEADING_SQL =
  "\\m(?:(?:existing|pending|anticipated)[^a-z0-9]+litigation|name[^a-z0-9]+of[^a-z0-9]+case)\\M";

export const LITIGATION_AGENDA_PAGE_CAPTION_SQL = "\\mv\\.[^a-z0-9]+[a-z0-9]";

const MAX_CALL_EARLY_MINUTES = 5;

const MAX_CALL_DELAY_MINUTES = 10;

const ANCHOR_WINDOW_WORDS = 4;

const CLOCK_RE = /\b(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?\b/gi;
const WALL_CLOCK_24H = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CALL_TO_ORDER_LINE = /\b(?:call(?:ed)?\s+(?:the\s+[^.\n]{0,120}\s+)?to\s+order|convened\s+at)\b/i;
const ADJOURN_OR_RECESS = /\b(?:adjourn|recess|reconven)\b/i;
const SESSION_TIME_LINE = /\b(?:study\s+session|closed\s+session|regular\s+meeting|special\s+meeting|special\s+order\s+of\s+business|adjourned|workshop|call\s+to\s+order|convene)\b/i;
const COMMENT_DEADLINE_LINE = /\b(?:public\s+comment|submit|deadline|prior\s+to)\b/i;

const TRAILING_PRESENTER = /\s*(?:[-–—]\s*|\(\s*)(?:present(?:ation|ed)|report(?:ed)?)\s+by\b.*$/i;
const SKIP_AGENDA_ITEM = /\b(?:minutes|mintues|minues|register\s+of\s+demands|warrant\s+register|check\s+register|claims\s+and\s+demands|salute\s+to\s+the\s+flag|pledge\s+of\s+allegiance|invocation|roll\s+call|call\s+to\s+order|adjourn(?:ment)?\s+the|waive\s+(?:the\s+)?reading\s+in\s+full|direct\s+the\s+mayor\s+to\s+read|threat\s+to\s+public\s+services|public\s+employee\s+(?:appointment|performance\s+evaluation)|labor\s+negotiators|real\s+property\s+negotiators|(?:oral|public)\s+communications?)\b|\b(?:motion|ayes|noes|abstain)\s*:/i;
const BOILERPLATE_PHRASE = /\b(?:call to order|roll call|pledge of allegiance|salute to the flag|public comments|closed session|consent calendar|waive the reading|waive reading in full|direct the mayor to read|read by titles? only|government code|existing litigation|anticipated litigation|labor negotiators|real property negotiators|employee performance evaluation|public employee appointment|threat to public services|council member items|future consideration|general comments|supplemental communications|adjourn(?:ment)? the)\b/i;
const PURE_PROCEDURAL_ITEM = /^(?:(?:first|second)\s+)?(?:city\s+council|successor\s+agency|housing\s+authority|public|study|closed|regular|special|adjourn(?:ed|ment)?|the|of|and|for|meeting|session|ab\s+1234|general|scheduled|unscheduled|matters|only|roll|call|to|order|comments?|pledge|allegiance|salute|flag|invocation|announcement|supplemental|communications|presentations?|council\s+member\s+items|future\s+consideration|\s)+$/i;
const LITIGATION_CASE = /(?:(?:(?:existing|pending|anticipated)\s+litigation\s*[-–—:]|name\s+of\s+case\s*:)\s*)?([a-z0-9][a-z0-9 .,&'()-]{2,80}\bv\.\s+[a-z0-9][a-z0-9 .,&'()-]{2,80})/i;

const GENERIC_WORDS: ReadonlySet<string> = new Set([
  "city", "council", "regular", "special", "meeting", "california", "public", "closed", "session",
  "study", "approve", "approved", "approval", "receive", "received", "file", "filed", "adopt",
  "adopted", "adoption", "resolution", "ordinance", "ordinances", "agreement", "contract",
  "between", "authorizing", "authorize", "authorized", "amendment", "amount", "pursuant",
  "section", "government", "code", "municipal", "staff", "report", "reports", "fiscal", "year",
  "orange", "county", "board", "authority", "agency", "successor", "housing", "commission",
  "committee", "district", "members", "member", "mayor", "clerk", "manager", "attorney",
  "director", "interim", "department", "heads", "motion", "action", "actions", "recommended",
  "recommendation", "proposed", "consideration", "reading", "read", "full", "direct", "title",
  "titles", "waive", "bidding", "requirements", "that", "this", "with", "from", "into", "under",
  "about", "and", "the", "for", "of", "to", "in", "on", "at", "by", "or", "as", "an", "a", "no",
  "per", "roll", "call", "order", "adjourn", "adjourned", "adjournment", "pledge", "allegiance",
  "invocation", "salute", "flag", "comments", "comment", "consent", "calendar", "existing",
  "litigation", "anticipated", "conference", "legal", "counsel", "general", "first", "second",
  "items", "item", "future", "present", "presented", "presentation", "absent", "reportable",
  "scheduled", "matters", "only", "monthly", "quarterly", "weekly", "annual", "update", "updates",
  "discussion", "regarding", "possible", "services", "investment", "treasury", "warrant",
  "warrants", "demands", "register", "check",
  "budget", "budgets", "budgetary", "operating", "capital", "improvement", "improvements",
  "program", "programs", "midyear", "biennial", "financial", "appropriation", "appropriations",
  "expenditure", "expenditures", "revenue", "revenues", "funding", "funds", "fund",
  "discuss", "provide", "direction", "oral", "workshop", "workshops", "ayes", "noes", "abstain", "none",
  "superior", "court", "courts", "case", "cases", "pending", "subdivision", "paragraph", "potential",
  "exposure", "significant", "number",
  "quarter", "quarters", "ended", "ending", "period", "periods", "third", "fourth", "semiannual",
  "through", "thru", "date", "dates", "prior", "current",
  "hearing", "hearings", "consider", "considering", "finding", "findings",
  "environmental", "quality", "ceqa", "categorically", "exempt", "exemption",
  "january", "february", "march", "april", "june", "july", "august", "september", "october",
  "november", "december", "sept",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
]);

const MUNICIPAL_CODE_TOKEN = /^[a-z]{2,4}mc$/;

interface AgendaPhrases {
  readonly businessPhrases: readonly string[];
  readonly litigationCases: readonly string[];
}

export function normalizeAnchorText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

export function buildExcludedAnchorWords(excludeNameTokens: readonly string[]): ReadonlySet<string> {
  const excluded = new Set<string>(GENERIC_WORDS);
  for (const raw of excludeNameTokens) {
    for (const token of normalizeAnchorText(raw).split(" ")) {
      if (token.length > 0) excluded.add(token);
    }
  }
  return excluded;
}

function parseClockMinutes(text: string): readonly number[] {
  const times: number[] = [];
  for (const match of text.matchAll(CLOCK_RE)) {
    let hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 1 || hour > 12 || minute > 59) continue;
    const meridiem = requireIndex(match, 3, "clock meridiem").toLowerCase();
    if (meridiem === "a") {
      if (hour === 12) hour = 0;
    } else if (hour !== 12) {
      hour += 12;
    }
    const total = hour * 60 + minute;
    if (!times.includes(total)) times.push(total);
  }
  return times;
}

function docCallTimes(pages: readonly MinutesContentPage[]): readonly number[] {
  const lines = pages.map((page) => page.content).join("\n").split(/\r?\n/);
  const times: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const windowText = lines.slice(i, i + 2).join(" ").replace(/\s+/g, " ");
    if (!CALL_TO_ORDER_LINE.test(windowText) || ADJOURN_OR_RECESS.test(windowText)) continue;
    for (const minute of parseClockMinutes(windowText)) {
      if (!times.includes(minute)) times.push(minute);
    }
  }
  return times;
}

function agendaSessionStartTimes(agenda: MeetingAgendaEvidence): readonly number[] {
  const times: number[] = [];
  const add = (minute: number): void => {
    if (!times.includes(minute)) times.push(minute);
  };
  const rawStarts: readonly string[] = [
    ...(agenda.startTime !== null ? [agenda.startTime] : []),
    ...(agenda.startTimes ?? []),
  ];
  for (const rawStart of rawStarts) {
    const wall = WALL_CLOCK_24H.exec(rawStart.trim());
    if (wall !== null) add(Number(wall[1]) * 60 + Number(wall[2]));
  }
  for (const page of agenda.agendaPages) {
    const lines = page
      .slice(0, 1500)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    for (let i = 0; i < lines.length; i++) {
      const line = requireIndex(lines, i, "agenda line");
      if (COMMENT_DEADLINE_LINE.test(line)) continue;
      const context = lines.slice(Math.max(0, i - 1), i + 2).join(" ");
      if (!SESSION_TIME_LINE.test(context)) continue;
      for (const minute of parseClockMinutes(line)) add(minute);
    }
  }
  return times;
}

function matchesScheduledStart(callMinute: number, scheduled: readonly number[]): boolean {
  return scheduled.some(
    (start) => callMinute >= start - MAX_CALL_EARLY_MINUTES && callMinute <= start + MAX_CALL_DELAY_MINUTES,
  );
}

export function callTimesMatchMeeting(
  pages: readonly MinutesContentPage[],
  meetingAgenda: MeetingAgendaEvidence,
  printedAgenda: MeetingAgendaEvidence,
): boolean {
  const mSchedule = agendaSessionStartTimes(meetingAgenda);
  const dSchedule = agendaSessionStartTimes(printedAgenda);
  if (mSchedule.length === 0 || dSchedule.length === 0) return false;
  const calls = docCallTimes(pages);
  let mOnly = 0;
  for (const call of calls) {
    const onM = matchesScheduledStart(call, mSchedule);
    const onD = matchesScheduledStart(call, dSchedule);
    if (onD && !onM) return false;
    if (onM && !onD) mOnly += 1;
  }
  return mOnly > 0;
}

function extractAgendaPhrases(
  agenda: MeetingAgendaEvidence,
  excludedWords: ReadonlySet<string>,
): AgendaPhrases {
  const businessPhrases: string[] = [];
  const litigationCases: string[] = [];
  const seenBusiness = new Set<string>();
  const seenCases = new Set<string>();

  for (const title of agenda.itemTitles) {
    if (SKIP_AGENDA_ITEM.test(title)) continue;
    const cleaned = normalizeAnchorText(title.replace(TRAILING_PRESENTER, ""));
    const words = cleaned.split(" ").filter((word) => word.length > 0);
    if (words.length < ANCHOR_WINDOW_WORDS || PURE_PROCEDURAL_ITEM.test(cleaned)) continue;
    if (words.length < 7 && BOILERPLATE_PHRASE.test(cleaned)) continue;
    if (!seenBusiness.has(cleaned)) {
      seenBusiness.add(cleaned);
      businessPhrases.push(cleaned);
    }
  }
  for (const page of agenda.agendaPages) {
    for (const rawLine of page.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line.length < 10 || line.length > 250 || SKIP_AGENDA_ITEM.test(line)) continue;
      const caseMatch = LITIGATION_CASE.exec(line);
      if (caseMatch === null) continue;
      const cleanedCase = normalizeAnchorText(requireIndex(caseMatch, 1, "litigation case"));
      const content = cleanedCase.split(" ").filter((word) => word.length >= 4 && !excludedWords.has(word));
      if (content.length >= 2 && !seenCases.has(cleanedCase)) {
        seenCases.add(cleanedCase);
        litigationCases.push(cleanedCase);
      }
    }
  }
  return { businessPhrases, litigationCases };
}

function isDistinctiveToken(word: string, excludedWords: ReadonlySet<string>): boolean {
  return (
    word.length >= 4 &&
    !/^\d+$/.test(word) &&
    !MUNICIPAL_CODE_TOKEN.test(word) &&
    !excludedWords.has(word)
  );
}

function distinctContentWordCount(words: readonly string[], excludedWords: ReadonlySet<string>): number {
  const unique = new Set<string>();
  for (const word of words) {
    if (isDistinctiveToken(word, excludedWords)) {
      unique.add(word);
    }
  }
  return unique.size;
}

interface ScoredAnchor {
  readonly text: string;
  readonly distinctWords: number;
}

function nonOverlappingAnchors(phrase: string, excludedWords: ReadonlySet<string>): readonly ScoredAnchor[] {
  const words = phrase.split(" ");
  if (words.length <= ANCHOR_WINDOW_WORDS) {
    const count = distinctContentWordCount(words, excludedWords);
    return count >= 2 ? [{ text: phrase, distinctWords: count }] : [];
  }
  const anchors: ScoredAnchor[] = [];
  let i = 0;
  while (i <= words.length - ANCHOR_WINDOW_WORDS) {
    if (!isDistinctiveToken(requireIndex(words, i, "anchor word"), excludedWords)) {
      i += 1;
      continue;
    }
    const span = words.slice(i, i + ANCHOR_WINDOW_WORDS);
    const count = distinctContentWordCount(span, excludedWords);
    if (count >= 2) {
      anchors.push({ text: span.join(" "), distinctWords: count });
      i += ANCHOR_WINDOW_WORDS;
    } else {
      i += 1;
    }
  }
  return anchors;
}

export function paddedAgendaOutline(agenda: MeetingAgendaEvidence | null): string {
  if (agenda === null) return " ";
  const combined = [...agenda.itemTitles, ...agenda.agendaPages].join(" ");
  return ` ${normalizeAnchorText(combined)} `;
}

export function countExclusiveAgendaMatches(
  agenda: MeetingAgendaEvidence,
  otherOutline: string,
  paddedDoc: string,
  excludedWords: ReadonlySet<string>,
): ExclusiveAgendaMatches {
  const phrases = extractAgendaPhrases(agenda, excludedWords);
  const seenAnchors = new Set<string>();
  let matchedItems = 0;
  let maxAnchorWords = 0;
  for (const phrase of phrases.businessPhrases) {
    let itemMatched = false;
    for (const anchor of nonOverlappingAnchors(phrase, excludedWords)) {
      const token = ` ${anchor.text} `;
      if (!otherOutline.includes(token) && paddedDoc.includes(token) && !seenAnchors.has(anchor.text)) {
        seenAnchors.add(anchor.text);
        itemMatched = true;
        if (anchor.distinctWords > maxAnchorWords) maxAnchorWords = anchor.distinctWords;
      }
    }
    if (itemMatched) {
      matchedItems += 1;
    }
  }
  let cases = 0;
  for (const litigationCase of phrases.litigationCases) {
    const token = ` ${litigationCase} `;
    if (!otherOutline.includes(token) && paddedDoc.includes(token)) {
      cases += 1;
    }
  }
  return {
    anchors: matchedItems,
    cases,
    maxAnchorWords,
    totalBusinessPhrases: phrases.businessPhrases.length,
  };
}
