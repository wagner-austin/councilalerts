import { requireIndex } from "@councilalerts/shared";
import {
  assessMinutesContent,
  MinutesContentReason,
  type MinutesContentAssessment,
  type MinutesContentPage,
} from "./minutes-content.js";
import { extractIsoDates } from "./minutes-file-dates.js";
import {
  buildExcludedAnchorWords,
  callTimesMatchMeeting,
  countExclusiveAgendaMatches,
  normalizeAnchorText,
  paddedAgendaOutline,
  type MeetingAgendaEvidence,
} from "./minutes-agenda-evidence.js";

export enum MinutesCorroborationProof {

  ApprovesPriorMinutes = "approves-prior-minutes",

  DemandsPeriodAfterPrintedDate = "demands-period-after-printed-date",

  CallTimesMatchMeeting = "call-times-match-meeting",

  AgendaItemsMatchMeeting = "agenda-items-match-meeting",
}

export interface ApprovedMinutesCorroboration {

  readonly approvalNamedMeeting: boolean;

  readonly meetingAgenda: MeetingAgendaEvidence;

  readonly printedDateAgenda: MeetingAgendaEvidence | null;

  readonly bodyHeldDates: readonly string[];

  readonly excludeNameTokens: readonly string[];
}

export interface CorroboratedMinutesAssessment extends MinutesContentAssessment {
  readonly corroborationProofs: readonly MinutesCorroborationProof[];
}

const EMPTY_PROOFS: readonly MinutesCorroborationProof[] = Object.freeze([]);

const BODY_MARKER = /\b(?:CALL\s+(?:MEETING\s+)?TO\s+ORDER|ROLL\s+CALL|CONSENT\s+CALENDAR)\b/i;
const ADJOURNMENT_MARKER = /\b(?:ADJOURN(?:ED)?\s+THE\s+(?:(?:REGULAR|SPECIAL|ADJOURNED|JOINT)\s+)?MEETING|adjourned\s+the\s+(?:(?:regular|special|adjourned|joint)\s+)?meeting\s+at)\b/i;
const APPENDED_REPORT_HEADER = /\b(?:COUNCIL\s+ACTION\s+REQUEST|AGENDA\s+REPORT|STAFF\s+REPORT)\b/i;
const APPROVED_BY_STAMP = /\b(?:these\s+minutes\s+were\s+approved|approved\s+by\s+the\s+(?:city\s+)?council\s+on|minutes\s+approved\s+on|approved\s+the\s+minutes\s+for\s+(?:the\s+)?[^.;\n]{0,80}\bmeeting\s+of\b)/i;
const MAX_CHROME_LINE_LENGTH = 160;
const PAGE_CHROME_LABEL = /^(?:page\s+\d+(?:\s+of\s+\d+)?|\[header:\].*)$/i;
const FOOTER_BLOCK = /\r?\n\[Footer:\][\s\S]*$/i;
const NUMBERED_OR_LETTERED_ITEM = /(?:^|\b(?:approved|consent)\s+)(?:\d+(?:\.\d+)*|[A-Z])\.\s+/i;

const DATE_LITERAL =
  "(?:(?:january|february|march|april|may|june|july|august|september|october|november|december|" +
  "jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\\.?\\s+\\d{1,2},?\\s+\\d{4}|" +
  "\\d{1,2}[/-]\\d{1,2}[/-](?:\\d{4}|\\d{2}))";
const DATE_LIST = `${DATE_LITERAL}(?:\\s*(?:,|and)\\s*${DATE_LITERAL})*`;
const APPROVAL_VERB = "(?:approve(?:d|al)?|receive\\s+and\\s+file|received\\s+and\\s+filed|adopt(?:ed)?)";
const APPROVAL_VERB_LINE = new RegExp(`\\b${APPROVAL_VERB}\\b`, "i");
const MINUTES_NOUN = "(?:minutes|mintues|minues)";
const MINUTES_QUALIFIER =
  "(?:the|a|draft|regular|special|adjourned|joint|closed|study|city|council|successor|" +
  "agency|board|authority|commission|meeting|meetings|session|sessions|held|on|and|,|\\/)";

const E1_MINUTES_THEN_DATE = new RegExp(
  `\\b${APPROVAL_VERB}\\b[^.;\\n]{0,80}\\b${MINUTES_NOUN}\\b[^.;\\n]{0,120}?` +
    `\\b(?:of|for|from|held\\s+on|dated)\\b(?:\\s+${MINUTES_QUALIFIER}){0,14}\\s+(${DATE_LIST})`,
  "gi",
);
const E1_DATE_THEN_MINUTES = new RegExp(
  `\\b${APPROVAL_VERB}\\b(?:\\s+${MINUTES_QUALIFIER}){0,6}\\s+(${DATE_LIST})` +
    `(?:\\s+${MINUTES_QUALIFIER}){0,12}\\s+${MINUTES_NOUN}\\b`,
  "gi",
);

const DEMANDS_LABEL = /\b(?:register\s+of\s+demands|warrant\s+register|check\s+register|claims\s+and\s+demands|demands\s+register)\b/i;
const DEMANDS_CLAUSE_SPAN = new RegExp(
  `${DEMANDS_LABEL.source}[^.;\\n]{0,80}?` +
    "\\b(\\d{1,2}[/-]\\d{1,2}[/-](?:\\d{4}|\\d{2})|[a-z]+\\s+\\d{1,2},?\\s+\\d{4})" +
    "\\s*(?:to|through|thru|[-–—])\\s*" +
    "(\\d{1,2}[/-]\\d{1,2}[/-](?:\\d{4}|\\d{2})|[a-z]+\\s+\\d{1,2},?\\s+\\d{4})\\b",
  "gi",
);

function isAdjacentYearSameMonthDay(printedDate: string, claimedDate: string): boolean {
  return (
    printedDate.slice(4) === claimedDate.slice(4) &&
    Math.abs(Number(printedDate.slice(0, 4)) - Number(claimedDate.slice(0, 4))) === 1
  );
}

function resolveMisprintedHeadingYear(
  extracted: readonly MinutesContentPage[],
  expectedPageCount: number,
  printedDate: string,
): string {
  const monthDay = printedDate.slice(4);
  if (monthDay === "-02-29") return printedDate;
  const year = Number(printedDate.slice(0, 4));
  for (const candidate of [`${year + 1}${monthDay}`, `${year - 1}${monthDay}`]) {
    if (assessMinutesContent(extracted, expectedPageCount, candidate).reason === MinutesContentReason.Verified) {
      return candidate;
    }
  }
  return printedDate;
}

function normalizeChromeLine(line: string): string {
  return line.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();
}

function collectRepeatingEdgeLines(
  pages: readonly MinutesContentPage[],
  edge: "leading" | "trailing",
): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const page of pages) {
    const lines = page.content.replace(FOOTER_BLOCK, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    const slice = edge === "leading" ? lines.slice(0, 3) : lines.slice(-3);
    const seen = new Set(slice.filter((l) => l.length <= MAX_CHROME_LINE_LENGTH).map(normalizeChromeLine));
    for (const key of seen) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= 2).map(([key]) => key));
}

function isRunningChromeLine(trimmed: string, printedDate: string, repeating: ReadonlySet<string>): boolean {
  if (trimmed.length === 0 || PAGE_CHROME_LABEL.test(trimmed)) return true;
  if (trimmed.length > MAX_CHROME_LINE_LENGTH || NUMBERED_OR_LETTERED_ITEM.test(trimmed) || APPROVAL_VERB_LINE.test(trimmed)) {
    return false;
  }
  return extractIsoDates(trimmed).includes(printedDate) || repeating.has(normalizeChromeLine(trimmed));
}

function stripPageChrome(
  content: string,
  pageIndex: number,
  printedDate: string,
  repeatingLeading: ReadonlySet<string>,
  repeatingTrailing: ReadonlySet<string>,
): string {
  const lines = content.replace(FOOTER_BLOCK, "").split(/\r?\n/);
  let start = 0;
  let end = lines.length;
  if (pageIndex > 0) {
    while (start < end && isRunningChromeLine(requireIndex(lines, start, "page line").trim(), printedDate, repeatingLeading)) {
      start += 1;
    }
  }
  while (end > start && isRunningChromeLine(requireIndex(lines, end - 1, "page line").trim(), printedDate, repeatingTrailing)) {
    end -= 1;
  }
  return lines.slice(start, end).join("\n");
}

function extractMinutesBody(pages: readonly MinutesContentPage[], printedDate: string): string {
  const repeatingLeading = collectRepeatingEdgeLines(pages, "leading");
  const repeatingTrailing = collectRepeatingEdgeLines(pages, "trailing");
  let adjourned = false;
  const bodyPages: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const page = requireIndex(pages, i, "minutes page");
    if (adjourned && APPENDED_REPORT_HEADER.test(page.content)) break;
    bodyPages.push(stripPageChrome(page.content, i, printedDate, repeatingLeading, repeatingTrailing));
    if (ADJOURNMENT_MARKER.test(page.content)) adjourned = true;
  }
  const full = bodyPages.join("\n");
  const marker = full.search(BODY_MARKER);
  const bodyStart = marker >= 0 ? marker : Math.min(350, full.length);
  return full.slice(bodyStart);
}

function normalizeClauseBreaks(body: string): string {
  return body
    .replace(/\r?\n(?!\s*(?:[A-Z]|\d+)\.\s+)/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ");
}

function lastHeldDateBefore(bodyHeldDates: readonly string[], targetDate: string): string | null {
  let best: string | null = null;
  for (const date of bodyHeldDates) {
    if (date < targetDate && (best === null || date > best)) best = date;
  }
  return best;
}

function countInterveningHeldDates(
  bodyHeldDates: readonly string[],
  startDate: string,
  endDate: string,
): number {
  const seen = new Set<string>();
  for (const date of bodyHeldDates) {
    if (date > startDate && date < endDate) seen.add(date);
  }
  return seen.size;
}

type PriorMinutesMatch = "last-held-before-m" | "printed-date" | null;

const CLAUSE_SPLIT = /[\n;]+|(?<=[a-z]{2,})\.(?=\s|$)/i;

function approvesPriorMinutes(
  pages: readonly MinutesContentPage[],
  printedDate: string,
  minAfterDate: string,
  claimedDate: string,
  bodyHeldDates: readonly string[],
): PriorMinutesMatch {
  const clauses = normalizeClauseBreaks(extractMinutesBody(pages, printedDate)).split(CLAUSE_SPLIT);
  const lastBeforeM = lastHeldDateBefore(bodyHeldDates, claimedDate);
  let matchedPrinted = false;
  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (clause.length === 0 || APPROVED_BY_STAMP.test(clause)) continue;
    const isItemClause = NUMBERED_OR_LETTERED_ITEM.test(clause);
    for (const pattern of [E1_MINUTES_THEN_DATE, E1_DATE_THEN_MINUTES]) {
      pattern.lastIndex = 0;
      for (const match of clause.matchAll(pattern)) {
        const dates = extractIsoDates(requireIndex(match, 1, "minutes approval date list"));
        if (lastBeforeM !== null && lastBeforeM > minAfterDate && dates.includes(lastBeforeM)) {
          return "last-held-before-m";
        }
        if (isItemClause && dates.includes(printedDate)) {
          matchedPrinted = true;
        }
      }
    }
  }
  return matchedPrinted ? "printed-date" : null;
}

function extractDemandsSpans(text: string): readonly { readonly start: string; readonly end: string }[] {
  const normalized = normalizeClauseBreaks(text);
  const spans: { readonly start: string; readonly end: string }[] = [];
  const seen = new Set<string>();
  DEMANDS_CLAUSE_SPAN.lastIndex = 0;
  for (const match of normalized.matchAll(DEMANDS_CLAUSE_SPAN)) {
    const [start] = extractIsoDates(requireIndex(match, 1, "demands start date"));
    const [end] = extractIsoDates(requireIndex(match, 2, "demands end date"));
    if (start === undefined || end === undefined || start > end) continue;
    const key = `${start}:${end}`;
    if (!seen.has(key)) {
      seen.add(key);
      spans.push({ start, end });
    }
  }
  return spans;
}

function agendaDemandsSpanKeys(agenda: MeetingAgendaEvidence | null): ReadonlySet<string> {
  const keys = new Set<string>();
  if (agenda === null) return keys;
  const combined = [...agenda.itemTitles, ...agenda.agendaPages].join("\n");
  for (const span of extractDemandsSpans(combined)) {
    keys.add(`${span.start}:${span.end}`);
  }
  return keys;
}

function demandsPeriodAfterPrintedDate(
  pages: readonly MinutesContentPage[],
  printedDate: string,
  minAfterDate: string,
  claimedDate: string,
  meetingAgenda: MeetingAgendaEvidence,
  printedDateAgenda: MeetingAgendaEvidence | null,
  bodyHeldDates: readonly string[],
): boolean {
  const mSpans = agendaDemandsSpanKeys(meetingAgenda);
  if (mSpans.size === 0) return false;
  const dSpans = agendaDemandsSpanKeys(printedDateAgenda);
  const docSpans = extractDemandsSpans(extractMinutesBody(pages, printedDate));
  for (const { start, end } of docSpans) {
    if (end <= minAfterDate || end > claimedDate) continue;
    const key = `${start}:${end}`;
    if (!mSpans.has(key) || dSpans.has(key)) continue;
    if (countInterveningHeldDates(bodyHeldDates, minAfterDate, end) === 0) return true;
  }
  return false;
}

function unchanged(initial: MinutesContentAssessment): CorroboratedMinutesAssessment {
  return Object.freeze({ ...initial, corroborationProofs: EMPTY_PROOFS });
}

export function corroborateMisheadedMinutes(
  extracted: readonly MinutesContentPage[],
  expectedPageCount: number,
  claimedDate: string,
  initial: MinutesContentAssessment,
  context: ApprovedMinutesCorroboration,
): CorroboratedMinutesAssessment {
  if (!context.approvalNamedMeeting || initial.reason !== MinutesContentReason.WrongDate || initial.dates.length !== 1) {
    return unchanged(initial);
  }
  const printedDate = requireIndex(initial.dates, 0, "single printed heading date");
  if (isAdjacentYearSameMonthDay(printedDate, claimedDate)) {
    return unchanged(initial);
  }
  const printedAssessment = assessMinutesContent(extracted, expectedPageCount, printedDate);
  if (printedAssessment.reason !== MinutesContentReason.Verified) {
    return unchanged(initial);
  }
  const effectivePrintedDate = resolveMisprintedHeadingYear(extracted, expectedPageCount, printedDate);
  if (printedDate >= claimedDate || effectivePrintedDate >= claimedDate) {
    return unchanged(initial);
  }
  const minAfterDate = effectivePrintedDate > printedDate ? effectivePrintedDate : printedDate;
  const resolvedPrintedAgenda = effectivePrintedDate === printedDate ? context.printedDateAgenda : null;

  const excludedWords = buildExcludedAnchorWords(context.excludeNameTokens);
  const paddedDoc = ` ${normalizeAnchorText(extracted.map((page) => page.content).join(" "))} `;
  const mOutline = paddedAgendaOutline(context.meetingAgenda);
  const dOutline = paddedAgendaOutline(resolvedPrintedAgenda);

  let dBusinessPhrases = 0;
  if (context.printedDateAgenda !== null) {
    const dOnly = countExclusiveAgendaMatches(context.printedDateAgenda, mOutline, paddedDoc, excludedWords);
    if (dOnly.anchors > 0 || dOnly.cases > 0) {
      return unchanged(initial);
    }
    dBusinessPhrases = dOnly.totalBusinessPhrases;
  }

  const proofs: MinutesCorroborationProof[] = [];
  const e1Match: PriorMinutesMatch = approvesPriorMinutes(
    extracted,
    printedDate,
    minAfterDate,
    claimedDate,
    context.bodyHeldDates,
  );
  if (e1Match !== null) {
    proofs.push(MinutesCorroborationProof.ApprovesPriorMinutes);
  }
  const hasE2 = demandsPeriodAfterPrintedDate(
    extracted,
    printedDate,
    minAfterDate,
    claimedDate,
    context.meetingAgenda,
    resolvedPrintedAgenda,
    context.bodyHeldDates,
  );
  if (hasE2) {
    proofs.push(MinutesCorroborationProof.DemandsPeriodAfterPrintedDate);
  }

  const hasE3 =
    resolvedPrintedAgenda !== null &&
    callTimesMatchMeeting(extracted, context.meetingAgenda, resolvedPrintedAgenda);
  if (hasE3) {
    proofs.push(MinutesCorroborationProof.CallTimesMatchMeeting);
  }

  const dAgendaComplete =
    resolvedPrintedAgenda !== null &&
    resolvedPrintedAgenda.itemTitles.length > 0 &&
    resolvedPrintedAgenda.agendaPages.length > 0 &&
    dBusinessPhrases > 0;
  let hasE4 = false;
  if (dAgendaComplete) {
    const mOnly = countExclusiveAgendaMatches(context.meetingAgenda, dOutline, paddedDoc, excludedWords);
    const singleItemMatch =
      mOnly.totalBusinessPhrases === 1 && mOnly.anchors === 1 && mOnly.maxAnchorWords >= 3;
    if (mOnly.anchors >= 2 || mOnly.cases >= 1 || singleItemMatch) {
      proofs.push(MinutesCorroborationProof.AgendaItemsMatchMeeting);
      hasE4 = true;
    }
  }

  const hasStandaloneProof = e1Match === "last-held-before-m" || hasE2 || hasE4;
  if (!hasStandaloneProof) {
    return unchanged(initial);
  }
  if (
    e1Match !== "last-held-before-m" &&
    countInterveningHeldDates(context.bodyHeldDates, minAfterDate, claimedDate) > 1
  ) {
    return unchanged(initial);
  }
  return Object.freeze({
    reason: MinutesContentReason.Verified,
    dates: initial.dates,
    firstPage: printedAssessment.firstPage,
    corroborationProofs: Object.freeze(proofs),
  });
}
