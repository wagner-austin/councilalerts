import { requireIndex } from "@councilalerts/shared";
import { MeetingType } from "./meeting-type.js";
import type { MinutesContentPage } from "./minutes-content.js";

export type RecordedMinutesSitting =
  | MeetingType.Adjourned
  | MeetingType.ClosedSession
  | MeetingType.Regular
  | MeetingType.Special
  | MeetingType.StudySession;

const ENDS_LOWER_PROSE = /(?:^|\s)[a-z][a-z'\u2019-]*[,;]?$/;
const ENDS_CONNECTOR_PROSE =
  /(?:[,;]|(?:^|\s)(?:of|the|a|an|to|for|at|on|in|from|by|with|and|or|next|prior|previous|following|upcoming|last|this|that|its|their|our|his|her|regarding|concerning|approving|approve|held)|['\u2019]s)$/;
const HAS_LOWER_PROSE = /\b[a-z]{2,}\b/;
const PROSE_MONTH_DAY_END =
  /\b[a-z]{2,}\b.*\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}$/i;
const HEADING_WRAP_LEAD =
  /^(?:(?:final|action|draft|approved|official|summary)\s+)?(?:(?:minutes|agenda|notice|order)\s+(?:of|for)\b|city\s+council\s+of\b)/i;
const OPENS_ALL_CAPS_HEADING =
  /^(?:(?:[A-Z0-9]{1,3}\.\s+|\d{1,2}\s*:\s*\d{2}\s*[AP]\.?M\.?\s*[-\u2013\u2014]\s*))?(?:SPECIAL|REGULAR|ADJOURNED|EMERGENCY|CLOSED\s+SESSION|EXECUTIVE\s+SESSION|STUDY\s+SESSION|WORKSHOP|GENERAL\s+SESSION|MINUTES\s+OF)\b/;

export function isWrappedProseLine(previousLine: string | undefined, currentLine: string): boolean {
  if (previousLine === undefined) return false;
  const prev = previousLine.trim();
  if (prev.length === 0) return false;
  const curr = currentLine.trim();
  if (HEADING_WRAP_LEAD.test(prev) && !/[.?!]/.test(prev)) return false;
  if (OPENS_ALL_CAPS_HEADING.test(curr)) return false;
  if (PROSE_MONTH_DAY_END.test(prev) || ENDS_CONNECTOR_PROSE.test(prev)) return true;
  if (ENDS_LOWER_PROSE.test(prev) && (HAS_LOWER_PROSE.test(curr) || /[.?!,]$/.test(curr))) return true;
  return /[a-z]/.test(prev) && !/[.?!:]$/.test(prev) && /^[a-z]/.test(curr);
}

const NON_RECORDED_LINE =
  /\b(?:next\s+(?:regular|special|adjourned)\s+meeting|will\s+be\s+held|continued\s+from|adjourned\s+(?:the\s+[^.\n]{0,60}\s+)?to\b|after\s+the\s+regular\s+meeting|hear\s+regular\s+meeting\s+agenda|no\s+closed\s+session(?:\s+meeting)?\s+was\s+held|minutes\s+of\s+(?:the\s+)?(?:regular|special|adjourned|closed|executive|study)[^.\n]{0,80}\b(?:approved|received|filed)\b|approv(?:e|al\s+of)\s+(?:the\s+)?minutes\s+of|receive\s+and\s+file\s+(?:the\s+)?(?:draft\s+)?minutes|santa'?s\s+workshop|commissioner\s+workshop|special\s+notice)\b/i;

const REGULAR_EXEC_SESSION = /\b(?:special\s+)?regular(?:\s+and\s+\w+)?\s+executive\s+session\b/gi;
const ADJOURNED_SPECIAL = /\badjourned\s+(?:and\s+)?special(?:\s+(?:virtual\s+)?meeting)?\b/gi;
const ADJOURNED_REGULAR =
  /\b(?:adjourned\s+(?:and\s+)?regular|regular\s+adjourned)(?:\s+(?:hybrid\/in-person\s+)?meeting)?\b/gi;

const RUNNING_HEADER_LINE =
  /^(?:City Council(?:\/Planning Agency| Special Meeting| Meeting)? Minutes \d{1,3} [A-Z][a-z]+ \d{1,2}, (?:19|20)\d{2}|Minutes [A-Z][a-z]+ \d{1,2}, (?:19|20)\d{2}(?:\s+Vol\.\s*\d+\s*Pg\.\s*\d+)?)$/i;

const CALL_BOUNDARY =
  /\b(?:call\s+(?:the\s+meeting\s+)?to\s+order|roll\s+call|pledge\s+of\s+allegiance|invocation)\b/i;

const MOD = "(?:(?:hybrid|in-person|virtual|telephonic|teleconferenced|joint|open|and|\\/|-)\\s*){0,4}";
const REGULAR_HEADING = new RegExp(
  `\\bregular\\s+${MOD}(?:city\\s+council\\s+)?(?:meeting|session)s?\\b|` +
    `\\bregular\\s+city\\s+council\\b|` +
    `\\bregular\\s+\\d{1,2}:\\d{2}\\s*[ap]\\.?m\\.?\\b|` +
    `\\bspecial,?\\s+and\\s+(?:[^.\\n]{0,40}\\s+)?regular\\b|\\bregular,?\\s+and\\s+(?:[^.\\n]{0,40}\\s+)?special\\b|` +
    `\\bregular\\s+(?:(?:meeting|session)\\s+)?minutes\\b|\\bminutes\\s+of\\s+(?:a\\s+|the\\s+)?(?:joint\\s+)?regular\\b|` +
    `\\bgeneral\\s+session\\b|` +
    `\\bregular\\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\s+\\d{1,2},?\\s+\\d{4}\\s+meeting\\b`,
  "i",
);
const SPECIAL_HEADING = new RegExp(
  `\\bspecial\\s*${MOD}(?:city\\s+council[^.\\n]{0,60})?(?:meeting|session)s?\\b|` +
    `\\bspecial,?\\s+and\\s+(?:[^.\\n]{0,40}\\s+)?regular\\b|\\bregular,?\\s+and\\s+(?:[^.\\n]{0,40}\\s+)?special\\b|` +
    `\\bspecial\\s*(?:meeting|session)\\s+minutes\\b|\\bemergency\\s+meeting\\b|` +
    `\\bminutes\\s+of\\s+(?:a\\s+|the\\s+)?(?:joint\\s+)?special\\b`,
  "i",
);

const SECTION_HEADING_LINE =
  /^(?:(?:[A-Z0-9]{1,3}\.\s+|\d{1,2}\s*:\s*\d{2}\s*[ap]\.?\s*m\.?\s*[-\u2013\u2014]\s*))?(?:minutes\s+of\s+(?:the\s+|a\s+)?|city\s+council\b|special,?\s+and\s+(?:joint\s+)?regular|regular,?\s+and\s+(?:joint\s+)?special|special\s*(?:joint\s+)?(?:city\s+council\s+)?(?:meeting|session|closed\s+session)|regular\s*(?:joint\s+)?(?:city\s+council\s+)?(?:meeting|session)|adjourned\s+(?:and\s+)?(?:regular|special)\s+|closed\s+session|executive(?:\s+and\s+\w+)?\s+session|study\s+session|workshop\b|report\s+of\s+closed\s+session\s*\/\s*workshop|general\s+session|action\s+agenda\b|public\s+comments\s*[-\u2013\u2014]\s*regular\s+session\b|regular\s+business\b)|^[A-Z0-9 /&-]{2,60}\bWORKSHOP\s+\d{1,2}:\d{2}/i;

const RECORDED_CALL_LINE =
  /\b(?:(?:was\s+)?called\s+(?:the\s+[^.\n]{0,160}\s+)?to\s+order|call\s+to\s+order\s+(?:the\s+)?(?:regular|special|adjourned|study|closed|anaheim)|met\s+in\s+(?:a\s+)?(?:regular|special|closed|executive|study|adjourned)|convened\s+(?:on\s+[^.\n]{0,60}\s+)?(?:at\s+\d|in\s+a)|recessed\s+to\s+(?:a\s+)?closed\s+session|entered\s+(?:into\s+)?closed\s+session|an\s+executive\s+session\s+was\s+held|recessed\s+to\s+their\s+\d{1,2}:\d{2}\s*[ap]\.?m\.?\s+regular\s+meeting|adjourned\s+from\s+the\s+study\s+session|ordered\s+the\s+meeting\s+into\s+closed\s+session)\b/i;

const ORDER_OF_BUSINESS_REGULAR =
  /order\s+of\s+business\s*:\s*public\s+sessions\s+of\s+all\s+regular\s+meetings/i;

const OPEN_REGULAR_BUSINESS =
  /\b(?:consent\s+calendar|public\s+hearings?|open\s+session|regular\s+agenda|city\s+manager'?s?\s+report|council\s*(?:member)?\s*comments)\b/i;

const CLOSED_SESSION_PHRASE = /\b(?:closed|executive)(?:\s+and\s+\w+)?\s+session\b/i;
const NO_CLOSED_SESSION_PHRASE = /\bno\s+closed\s+session\b/i;
const STUDY_SESSION_PHRASE = /\bstudy\s+session\b/i;
const WORKSHOP_PHRASE = /\bworkshop\b/i;
const REGULAR_BUSINESS_START =
  /^(?:regular\s+business|public\s+comments\s*[-\u2013\u2014]\s*regular\s+session|\d{1,2}:\d{2}\s*[ap]\.?m\.?\s*[-\u2013\u2014]\s*city\s+council(?:\s|$))\b/i;
const ADJOURNED_MEETING_PHRASE = /\badjourned\s+(?:joint\s+)?meeting\b/i;
const NUMBERED_AGENDA_LINE = /^\d+\.\s+/;
const MINUTES_WORD = /\bminutes\b/i;

function expandTableLine(line: string): readonly string[] {
  const cleaned = line.replace(/^\s*\[Title:\s*|\s*\]\s*$/g, "").trim();
  if (!cleaned.startsWith("|") && !cleaned.includes(" / ")) return [cleaned];
  return cleaned
    .split("|")
    .flatMap((cell) => cell.split(/\s+\/\s+/))
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^-+$/.test(part));
}

function addSittingsFromFragment(
  raw: string,
  out: Set<RecordedMinutesSitting>,
  allowBareWorkshop: boolean,
): void {
  if (NON_RECORDED_LINE.test(raw)) return;
  let text = raw.replace(/\u00a0/g, " ");
  REGULAR_EXEC_SESSION.lastIndex = 0;
  if (REGULAR_EXEC_SESSION.test(text)) {
    out.add(MeetingType.ClosedSession);
    REGULAR_EXEC_SESSION.lastIndex = 0;
    text = text.replace(REGULAR_EXEC_SESSION, " ");
  }
  ADJOURNED_SPECIAL.lastIndex = 0;
  if (ADJOURNED_SPECIAL.test(text)) {
    out.add(MeetingType.Adjourned);
    out.add(MeetingType.Special);
    ADJOURNED_SPECIAL.lastIndex = 0;
    text = text.replace(ADJOURNED_SPECIAL, " ");
  }
  ADJOURNED_REGULAR.lastIndex = 0;
  if (ADJOURNED_REGULAR.test(text)) {
    out.add(MeetingType.Adjourned);
    out.add(MeetingType.Regular);
    ADJOURNED_REGULAR.lastIndex = 0;
    text = text.replace(ADJOURNED_REGULAR, " ");
  }
  if (CLOSED_SESSION_PHRASE.test(text) && !NO_CLOSED_SESSION_PHRASE.test(text)) {
    out.add(MeetingType.ClosedSession);
  }
  if (STUDY_SESSION_PHRASE.test(text) || (allowBareWorkshop && WORKSHOP_PHRASE.test(text))) {
    out.add(MeetingType.StudySession);
  }
  if (SPECIAL_HEADING.test(text)) {
    out.add(MeetingType.Special);
  }
  if (REGULAR_HEADING.test(text) || REGULAR_BUSINESS_START.test(text)) {
    out.add(MeetingType.Regular);
  }
  if (ADJOURNED_MEETING_PHRASE.test(text)) {
    out.add(MeetingType.Adjourned);
  }
}

export function recordedMinutesSittings(
  pages: readonly MinutesContentPage[],
): readonly RecordedMinutesSitting[] {
  const headingTypes = new Set<RecordedMinutesSitting>();
  const bodyTypes = new Set<RecordedMinutesSitting>();

  for (const [pageIndex, page] of pages.entries()) {
    const normalized = page.content.replace(/\u00a0/g, " ");
    const lines = normalized
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .flatMap(expandTableLine);
    const firstLine = lines[0];
    const startIndex = firstLine !== undefined && RUNNING_HEADER_LINE.test(firstLine) ? 1 : 0;

    if (pageIndex === 0 && ORDER_OF_BUSINESS_REGULAR.test(normalized)) {
      headingTypes.add(MeetingType.Regular);
    }

    const isMinutesHeaderPage =
      pageIndex === 0 ||
      (startIndex === 0 &&
        lines.slice(0, 6).some(
          (line, idx) =>
            MINUTES_WORD.test(line) &&
            !RUNNING_HEADER_LINE.test(line) &&
            !NUMBERED_AGENDA_LINE.test(line) &&
            !NON_RECORDED_LINE.test(line) &&
            !isWrappedProseLine(idx > 0 ? lines[idx - 1] : undefined, line),
        ));
    if (isMinutesHeaderPage) {
      const topLimit = Math.min(lines.length, startIndex + 24);
      let headerEnd = topLimit;
      for (let i = startIndex; i < topLimit; i++) {
        const line = requireIndex(lines, i, "minutes header line");
        if (NUMBERED_AGENDA_LINE.test(line) || CALL_BOUNDARY.test(line)) {
          headerEnd = i;
          break;
        }
      }
      const target = pageIndex === 0 ? headingTypes : bodyTypes;
      for (let i = startIndex; i < headerEnd; i++) {
        const line = requireIndex(lines, i, "minutes header line");
        const prev = i > startIndex ? lines[i - 1] : undefined;
        if (pageIndex > 0 && isWrappedProseLine(prev, line)) continue;
        addSittingsFromFragment(line, target, true);
        const windowText = lines.slice(i, Math.min(headerEnd, i + 3)).join(" ");
        addSittingsFromFragment(windowText, target, true);
      }
    }

    for (let i = startIndex; i < lines.length; i++) {
      const line = requireIndex(lines, i, "minutes body line");
      const prev = i > startIndex ? lines[i - 1] : undefined;
      let wrappedNonRecorded = false;
      for (let back = 1; back <= 3 && i - back >= startIndex; back++) {
        const prefix = lines.slice(i - back, i);
        if (prefix.some((prior) => /[.?!]$/.test(prior))) break;
        if (NON_RECORDED_LINE.test([...prefix, line].join(" "))) {
          wrappedNonRecorded = true;
          break;
        }
      }
      if (
        SECTION_HEADING_LINE.test(line) &&
        line.length <= 160 &&
        !isWrappedProseLine(prev, line) &&
        !wrappedNonRecorded
      ) {
        addSittingsFromFragment(line, bodyTypes, true);
      } else {
        const windowText = lines.slice(i, i + 2).join(" ");
        if (RECORDED_CALL_LINE.test(windowText)) {
          addSittingsFromFragment(windowText, bodyTypes, false);
        }
      }
    }
  }

  const combined = new Set<RecordedMinutesSitting>([...headingTypes, ...bodyTypes]);
  const headingHasExplicitNonRegular =
    headingTypes.has(MeetingType.Special) ||
    headingTypes.has(MeetingType.ClosedSession) ||
    headingTypes.has(MeetingType.StudySession) ||
    headingTypes.has(MeetingType.Adjourned);

  const onlyClosedOrStudy =
    combined.size > 0 &&
    [...combined].every(
      (sitting) => sitting === MeetingType.ClosedSession || sitting === MeetingType.StudySession,
    );

  if (!headingHasExplicitNonRegular && onlyClosedOrStudy) {
    const allText = pages.map((page) => page.content).join("\n");
    if (OPEN_REGULAR_BUSINESS.test(allText)) {
      combined.add(MeetingType.Regular);
    }
  }

  return Object.freeze([...combined].sort());
}

const PRIMEGOV_MIDNIGHT_ARTIFACT = /\b12:00:00\s*AM\b/gi;

const OPENING_CALL_TIME_PATTERNS: readonly RegExp[] = [
  /(?:called\s+(?:[^.]{0,220}?\s+)?to\s+order|met\s+in\s+[^.]{0,140}?|convened\s+[^.]{0,140}?)(?:\s+[^.]{0,80}?)?\s+at\s+(?:the\s+hour\s+of\s+)?(\d{1,2})\s*:\s*(\d{2})\s*([ap])\s*\.?\s*m\.?/i,
  /at\s+(?:the\s+hour\s+of\s+)?(\d{1,2})\s*:\s*(\d{2})\s*([ap])\s*\.?\s*m\.?[^.]{0,100}?(?:called\s+[^.]{0,100}?\s+to\s+order|convened)/i,
  /CALL\s+(?:MEETING\s+)?TO\s+ORDER\s*[-\u2013\u2014:]?\s*(?:at\s+)?(\d{1,2})\s*:\s*(\d{2})\s*([ap])\s*\.?\s*m\.?/i,
  /(\d{1,2})\s*:\s*(\d{2})\s*([ap])\s*\.?\s*m\.?\s*[-\u2013\u2014]?\s*(?:CALL\s+TO\s+ORDER|ROLL\s+CALL|CLOSED\s+SESSION|SPECIAL|REGULAR|STUDY|WORKSHOP|GENERAL\s+SESSION)/i,
  /(?:ROLL\s+CALL|CLOSED\s+SESSION|SPECIAL\s+MEETING|REGULAR\s+MEETING|STUDY\s+SESSION)\s*[-\u2013\u2014:]\s*(\d{1,2})\s*:\s*(\d{2})\s*([ap])\s*\.?\s*m\.?/i,
];

function format24HourTime(hourRaw: string, minuteRaw: string, meridiemRaw: string): string | null {
  let hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  if (meridiemRaw.toLowerCase() === "a") {
    if (hour === 12) hour = 0;
  } else if (hour !== 12) {
    hour += 12;
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function recordedMinutesCallTime(pages: readonly MinutesContentPage[]): string | null {
  const head = pages
    .slice(0, 2)
    .map((page) => page.content)
    .join("\n")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 3000)
    .replace(PRIMEGOV_MIDNIGHT_ARTIFACT, " ");
  for (const pattern of OPENING_CALL_TIME_PATTERNS) {
    const match = pattern.exec(head);
    if (match === null) continue;
    const formatted = format24HourTime(
      requireIndex(match, 1, "call time hour"),
      requireIndex(match, 2, "call time minute"),
      requireIndex(match, 3, "call time meridiem"),
    );
    if (formatted !== null) return formatted;
  }
  return null;
}
