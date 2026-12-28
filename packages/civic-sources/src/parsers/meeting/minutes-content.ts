import { extractIsoDates } from "./minutes-file-dates.js";
import { minutesTitleBlockDates } from "./minutes-title-block.js";
import { minutesFooterDates } from "./minutes-footers.js";
import {
  recordedMinutesCallTime,
  recordedMinutesSittings,
  type RecordedMinutesSitting,
} from "./minutes-sittings.js";
import { requireIndex } from "@councilalerts/shared";

export const MINUTES_CONTENT_RULE_VERSION = 26;

export interface MinutesContentPage {
  readonly pageNumber: number;
  readonly content: string;
}

export enum MinutesContentReason {
  Verified = "verified",
  Incomplete = "incomplete-pages",
  Placeholder = "placeholder",
  Website = "website-not-document",
  Summary = "unofficial-summary",
  Notice = "procedural-notice",
  Agenda = "agenda-without-minutes",
  WrongDate = "different-meeting-date",
  Review = "content-review-required",
}

export interface MinutesContentAssessment {
  readonly reason: MinutesContentReason;
  readonly dates: readonly string[];
  readonly firstPage: number | null;
}

export interface MinutesContentWithSittings extends MinutesContentAssessment {
  readonly recordedSittings: readonly RecordedMinutesSitting[] | null;
  readonly recordedCallTime: string | null;
}

const MINUTES_HEADING = /\bminutes\b/i;
const MINUTES_TITLE = /^(?:DRAFT\s+)?(?:(?:JOINT\s+)?(?:CITY\s+)?COUNCIL(?:\s*\/\s*(?:PLANNING\s+)?COMMISSION)?\s+)?(?:(?:(?:REGULAR|SPECIAL|ADJOURNED|JOINT)(?:\s+AND)?\s+)+MEETING\s+)?MINUTES\b/im;

const NAMED_MINUTES_TITLE = /^[A-Z][A-Z '’.-]{1,100} MINUTES[ \t]*\r?\nCity Council\b/m;
const AGENDA_HEADING = /^(?:AGENDA\b|[\s\S]{0,100}\b(?:AGENDA\s+REPORT|AGENDA\s+DEL\s+D[IÍ]A)\b)/i;

const MINUTES_APPROVAL_COVER = /^[\s\S]{0,100}\bAGENDA\s+(?:REPORT|ITEM)\b[\s\S]{0,600}\bSUBJECT\s*:[^\r\n]{0,80}\bMINUTES\b/i;
const NOTICE_HEADING = /\bNOTICE\s+OF\s+(?:CONTINUATION|CANCELLATION|ADJOURNMENT)\b/i;
const SUMMARY = /(?:not\s+a\s+record\s+of\s+(?:the\s+)?official\s+action|for\s+informational\s+purposes\s+only)/i;
const WEBSITE = /^(?:Loading\.{3}|Agenda Center\s*[•|]|Error Cookies are not enabled)/i;
const PLACEHOLDER = /\bARCHIVED\s+MEETING\b/i;
const PROCEEDINGS = /(?:(?<!\b(?:will|shall)\s+be\s+)(?<!\bscheduled\s+to\s+be\s+)\b(?:was\s+)?called\s+(?:the\s+[^.\n]{0,200}\s+)?to\s+order\b|\bCALL\s+TO\s+ORDER\s*(?:[–—-]\s*(?:Meeting\s+)?#\s*\d+\s*)?at\s+\d{1,2}:\s*\d{2}\b|\bCALL\s+MEETING\s+TO\s+ORDER\s*[–—-]\s*\d{1,2}:\s*\d{2}\b|\b(?:council|board)\s+met\s+(?:in|for)\b|\b(?:council|board)(?:\s+of\s+the\s+city\s+of\s+[a-z -]+,\s*California,?|\s*\/\s*Successor\s+Agency(?:\s+to\s+the\s+[a-z -]+\s+Redevelopment\s+Agency)?)?\s+convened\s+(?:on|at)\b|\bmotion\s+(?:was\s+)?(?:made|carried|passed|approved)\b|\b(?:moved|seconded)\s+by\b|\b(?:mayor|chair\w*)\s+[^.\n]{0,60}\s+adjourned\b|\b(?:mayor|chair\w*)\s+[^.\n]{1,60}\s+recessed\s+(?:the\s+[^.\n]{1,40}\s+)?at\s+\d{1,2}:\s*\d{2}\s*[ap]\.?\s*m\.?\s+and\s+reconvened\s+at\s+\d{1,2}:\s*\d{2}\s*[ap]\.?\s*m\.?)/i;
const CALL_HEADING = /\b(?:CALL\s+(?:MEETING\s+)?TO\s+ORDER|CONVENE\s+(?:CLOSED\s+SESSION|MEETING)|ROLL\s+CALL(?!\s+VOTE))\b|^\s*OPENING\b/im;

const ANNOTATED_CALL = /\bCALL\s+TO\s+ORDER\s+(?:the\s+)?[^.\n]{1,100}\b(?:COUNCIL|BOARD|AUTHORITY|AGENCY)\.\s+\d{1,2}:\s*\d{2}\s*[ap]\.?\s*m\.?\s+MEMBERS\s+PRESENT:\s+(?:Mayor|Council\s+Member|Board\s+Member)\s+[a-z]+\b/i;
const RECORDED_MOTION = /\bMOTION\s+BY\s+(?:COUNCILMEMBER|COUNCIL\s+MEMBER|MAYOR|CHAIR\w*)\s+[a-z][^.;]{0,100},\s+SECOND\s+BY\s+(?:COUNCILMEMBER|COUNCIL\s+MEMBER|MAYOR|CHAIR\w*)\s+[a-z][^.;]{0,100},\s+CARRIED\s+\d+\s*[-–]\s*\d+\b/i;
const MEMBER_ADJOURNMENT = /\bCouncil\s*Member\s+[a-z]+(?:-[a-z]+)*\s+adjourned\s+the\s+meeting\s+at\s+\d{1,2}:\s*\d{2}\s*[ap]\.?\s*m\.?/i;

const CALL_THE_MEETING = /\bCALL THE MEETING TO ORDER\b/i;

const RECORDED_CLOCK = /(?<!\b(?:will|shall) be )(?<!\bnot )\b(?:(?:adjourned|recessed|reconvened) (?:the meeting )?at|(?:adjournment|recessed) [–—-](?: adjourned the meeting at)?) \d{1,2}[:.] ?\d{2} [ap]\.? ?m\b/i;

const PRESIDING_TIMED_ACTION = /\bmayor [a-z]+ at \d{1,2}:\d{2} [ap]\.m\.[^.]{0,80}\b(?:adjourned|recessed)\b/i;

const MEMBERS_PRESENT = /\ball members were present\b/i;

const RECORDED_MEETING_OF = /\bcalled the [^.]{0,120} meeting of ([a-z]+ \d{1,2}, (?:19|20)\d{2}) to order at \d/i;

const SESSION_DATE_CALL = /\b[A-Z]{3,9} \d{1,2}, (?:19|20)\d{2} [–—-] \d{1,2}:\d{2} [AP]\.M\. CALL TO ORDER [–—-] The [^.]{0,200} was called to order\b/;

const LABELLED_TITLE_DATE = /^CALL TO ORDER ?\r?\n(?:[A-Z]+\r?\n)?[A-Z][a-z]+ \d{1,2}, (?:19|20)\d{2} ?\r?\n/;

const NUMBERED_RUNNING_HEAD = /^City Council(?:\/Planning Agency| Special Meeting| Meeting)? Minutes (\d{1,3}) [A-Z][a-z]+ \d{1,2}, (?:19|20)\d{2}\r\n/;

const CALLED_AT_ON = /\bcalled to order by (?:Mayor (?:Pro Tem )?|Council Member )[A-Z][a-z]+ at \d{1,2}:\d{2} ?p\.m\., on ([A-Z][a-z]+ \d{1,2}, (?:19|20)\d{2})\b/;

const RECORDED_OPENING_DATE = /\bCALL\s+TO\s+ORDER\s+(?:(?:Mayor|Chair\w*)\s+[^.]{1,80}\s+called\s+the\s+[^.]{1,200}\s+to\s+order|(?:The|A)\s+(?:(?:regular|special|adjourned|joint|emergency)\s+){0,3}meeting\s+[^.]{1,350}?\bwas\s+called\s+to\s+order)\s+at\s+\d{1,2}(?::\s*\d{2})?\s*[ap]\.?\s*m\.?\s*,?\s+on\s+(?:[a-z]+,\s+)?([a-z]+\s+\d{1,2},?\s+(?:19|20)\d{2})\b/i;
const APPROVAL_STAMP = /^.*\bAPPROVED\s+BY\b.*$/gim;
const HEADER_END = /\b(?:NOTICE|These\s+minutes|PUBLIC\s+COMMENTS?|ADJOURNMENT|CONSENT\s+CALENDAR|MOTION|ACTION(?=\s*:)|PREPARED\s+BY|APPROVED(?=\s*:)|Meetings\s+attended|SCHEDULE\s+OF\s+FUTURE\s+EVENTS|The\s+meeting\s+was\s+called)\b|^\s*\d+\.[ \t]+(?=\S)/im;

const NUMBERED_ITEM_START = /^\d+\.[ \t]*(?:\r?\n|$)/;

const CONTINUATION_ITEM_START = /^\d+[A-Z]\.[ \t]+/;

const CONTINUATION_HEADING = /^(?:(?:City of [^\r\n]{1,100}\r?\n){1,2}|(?:City\s+)?Council(?:\s*\/\s*[a-z ]+)?(?:\s+(?:Regular|Special|Adjourned|Joint))*\s+(?:Meeting|Agenda)\b|\d+[ \t]+(?:(?:Regular|Special|Adjourned|Joint|Emergency)[ \t]+Meeting[ \t]*[–—-][ \t]*)?[a-z]+[ \t]+\d{1,2},?[ \t]+(?:19|20)\d{2}[ \t]*(?:\r?\n|$))/i;
const FUTURE_MEETING = /\b(?:scheduled|continued|next)\b/i;
const WEEKDAY_DATE = /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+[a-z]+\s+\d{1,2},?\s+\d{4}\b/i;

const PRINT_HEADER = /^\s*\d{1,2}\/\d{1,2}\/\d{2}, \d{1,2}:\d{2} [AP]M [^\r\n]*\r?\nhttps?:\/\/\S+ (\d{1,4})\/\d{1,4}\r?\n/;

const PACKET_STAMP = /^(?:\s*\d{1,2}[-/]\d{1,2}[-/]\d{2}[ \t]*\/[ \t]*\d+[A-Z](?:\(\d+\))?[ \t]*\r?\n)?\s*\d{1,2}[-/]\d{1,2}[-/]\d{2}(?:[ \t]*\/[ \t]*\d+[A-Z](?:\(\d+\))?-(\d{1,4})|[ \t]*\r?\nPage:?[ \t]+(\d{1,4}))[ \t]*\r?\n/i;
const DATED_RECORDED_CALL = /(?<!\b(?:will|shall)\s+be\s+)(?<!\bscheduled\s+to\s+be\s+)\bcalled\s+to\s+order\b(?:\s+by\s+(?:Mayor|Chair\w*)\s+[^.]{1,80})?\s+on\s+([a-z]+\s+\d{1,2},?\s+(?:19|20)\d{2})\s+at\s+\d{1,2}:\s*\d{2}\b/i;

const WEEKDAYS: readonly string[] = Object.freeze(["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]);

const WRITTEN_WEEKDAY_DATE = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday),?\s+([a-z]+\s+\d{1,2},?\s+\d{4})\b/gi;

function withMisprintedYearsRead(page: MinutesContentPage, meetingDate: string): MinutesContentPage {
  const weekday = WEEKDAYS[new Date(`${meetingDate}T12:00:00Z`).getUTCDay()];
  const year = meetingDate.slice(0, 4);
  const content = page.content.replace(WRITTEN_WEEKDAY_DATE, (whole: string, day: string, written: string) => {
    const [printed] = extractIsoDates(written);
    return day.toLowerCase() === weekday && printed !== undefined && printed.slice(4) === meetingDate.slice(4) &&
      Math.abs(Number(printed.slice(0, 4)) - Number(year)) === 1
      ? `${whole.slice(0, -4)}${year}`
      : whole;
  });
  return { pageNumber: page.pageNumber, content };
}

function withoutPrintHeader(page: MinutesContentPage): MinutesContentPage {
  const header = PRINT_HEADER.exec(page.content);
  return header !== null && Number(header[1]) === page.pageNumber
    ? { pageNumber: page.pageNumber, content: page.content.slice(header[0].length) }
    : page;
}

function withoutPacketStamp(page: MinutesContentPage): MinutesContentPage {
  const stamp = PACKET_STAMP.exec(page.content);
  const stampPage = stamp?.[1] ?? stamp?.[2];
  return stamp !== null && Number(stampPage) === page.pageNumber
    ? { pageNumber: page.pageNumber, content: page.content.slice(stamp[0].length) }
    : page;
}

function openingDates(page: MinutesContentPage): readonly string[] {
  const started = page.content.trimStart();
  const head = NUMBERED_RUNNING_HEAD.exec(started);
  const text = (head !== null && Number(head[1]) === page.pageNumber ? started.slice(head[0].length) : started).trim();
  if (AGENDA_HEADING.test(text) || NOTICE_HEADING.test(text.slice(0, 1000)) || NUMBERED_ITEM_START.test(text) ||
      (page.pageNumber > 1 && CONTINUATION_ITEM_START.test(text))) return [];
  const opening = text.slice(0, 900).replace(APPROVAL_STAMP, "")
    .replace(/\s+,/g, ",").replace(/,(?=\d{4}\b)/g, ", ");
  const call = CALL_HEADING.exec(opening) ?? CALL_THE_MEETING.exec(opening);
  let header = opening.slice(0, call === null ? opening.length : call.index);
  if (call === null) {

    header = requireIndex(header.split(HEADER_END), 0, "minutes header");
    const lines = header.split(/\r?\n/);
    const dated = lines.findIndex((line) => extractIsoDates(line).length > 0);
    const title = lines.slice(0, dated + 1).join("\n");
    const followingTitle = MINUTES_TITLE.exec(lines.slice(dated + 1, dated + 4).join("\n"));

    header = dated >= 0 && (MINUTES_TITLE.test(title) || NAMED_MINUTES_TITLE.test(title))
      ? title
      : dated >= 0 && page.pageNumber === 1 &&
          (WEEKDAY_DATE.test(title) || DATED_RECORDED_CALL.test(text.slice(0, 1200).replace(/\s+/g, " "))) && followingTitle !== null
        ? `${title}\n${followingTitle[0]}`
        : lines.slice(0, 3).join("\n").slice(0, 500);
  } else if (MINUTES_HEADING.test(header) && extractIsoDates(header).length === 0) {
    const labelled = LABELLED_TITLE_DATE.exec(opening.slice(call.index));
    if (labelled !== null) header = `${header}\n${labelled[0]}`;
  }

  if (!MINUTES_HEADING.test(header)) {

    if (page.pageNumber !== 1 && call === null && !CONTINUATION_HEADING.test(header.trim())) return [];
    header = requireIndex(header.split(FUTURE_MEETING), 0, "minutes dated continuation");
    const normalizedOpening = opening.replace(/\s+/g, " ");
    const extendedOpening = text.slice(0, 1400).replace(/\s+/g, " ");
    if (!PROCEEDINGS.test(normalizedOpening) && !ANNOTATED_CALL.test(extendedOpening) &&
        !(page.pageNumber === 1 && MEMBERS_PRESENT.test(normalizedOpening))) return [];
  }

  const dates = extractIsoDates(header).filter((date) => /^(?:19|20)\d{2}-/.test(date));
  if (dates.length > 0) return dates;
  const flat = text.replace(/\s+/g, " ");
  const meetingOf = RECORDED_MEETING_OF.exec(flat);
  if (meetingOf !== null) return extractIsoDates(meetingOf[0]);
  const session = page.pageNumber === 1 && MINUTES_HEADING.test(header) ? SESSION_DATE_CALL.exec(flat) : null;
  if (session !== null) return extractIsoDates(session[0]);
  const calledAtOn = page.pageNumber === 1 && MINUTES_HEADING.test(header) ? CALLED_AT_ON.exec(flat) : null;
  if (calledAtOn !== null) return extractIsoDates(calledAtOn[0]);
  const recorded = RECORDED_OPENING_DATE.exec(opening.replace(/\s+/g, " "));
  return recorded === null ? [] : extractIsoDates(requireIndex(recorded, 1, "recorded opening date"));
}

interface AssessedSlice {
  readonly assessment: MinutesContentAssessment;
  readonly slice: readonly MinutesContentPage[] | null;
}

function assessMinutesSlice(
  extracted: readonly MinutesContentPage[],
  expectedPageCount: number,
  meetingDate: string,
): AssessedSlice {
  const result = (
    reason: MinutesContentReason,
    dates: readonly string[] = [],
    firstPage: number | null = null,
    slice: readonly MinutesContentPage[] | null = null,
  ): AssessedSlice => ({
    assessment: Object.freeze({ reason, dates: Object.freeze([...dates]), firstPage }),
    slice,
  });

  if (extracted.length !== expectedPageCount ||
      extracted.some((page, index) => page.pageNumber !== index + 1) ||
      extracted.every((page) => page.content.trim().length === 0)) {
    return result(MinutesContentReason.Incomplete);
  }
  const pages = extracted.map((page) => withMisprintedYearsRead(withoutPacketStamp(withoutPrintHeader(page)), meetingDate));
  const first = requireIndex(pages, 0, "complete minutes pages");
  const opening = first.content.trim();
  if (pages.length === 1 && PLACEHOLDER.test(opening)) return result(MinutesContentReason.Placeholder);
  if (pages.length === 1 && WEBSITE.test(opening)) return result(MinutesContentReason.Website);
  if (SUMMARY.test(opening.slice(0, 1200))) return result(MinutesContentReason.Summary);
  if (pages.length === 1 && NOTICE_HEADING.test(opening.slice(0, 1000))) return result(MinutesContentReason.Notice);

  if (AGENDA_HEADING.test(opening) && !(pages.length > 1 && MINUTES_APPROVAL_COVER.test(opening))) {
    return result(MinutesContentReason.Agenda);
  }
  const footers = minutesFooterDates(pages);
  const headings = pages.map((page) => {

    if (footers.length > 0 && page.pageNumber !== 1) return { page, dates: [], conflicting: false };
    const leading = openingDates(page);
    const title = page.pageNumber === 1 ? [...new Set([...minutesTitleBlockDates(page.content), ...footers])] : [];
    return {
      page,
      dates: [...new Set([...leading, ...title])],
      conflicting: title.length > 1 || (title.length > 0 && leading.some((date) => !title.includes(date))),
    };
  });
  const dates = [...new Set(headings.flatMap((heading) => heading.dates))];
  if (headings.some((heading) => heading.conflicting)) return result(MinutesContentReason.Review, dates);

  const normalizedOpening = opening.slice(0, 1200).replace(/\s+/g, " ");
  const recorded = [DATED_RECORDED_CALL, RECORDED_OPENING_DATE, RECORDED_MEETING_OF, CALLED_AT_ON].flatMap((pattern) => {
    const match = pattern.exec(normalizedOpening);
    return match === null ? [] : [match];
  });
  const firstDates = requireIndex(headings, 0, "first minutes heading").dates;
  if (firstDates.length > 0 && recorded.some((match) =>
    !extractIsoDates(requireIndex(match, 1, "dated recorded call")).some((date) => firstDates.includes(date)))) {
    return result(MinutesContentReason.Review, dates);
  }
  for (const [index, heading] of headings.entries()) {
    if (!heading.dates.includes(meetingDate)) continue;

    const following = headings.slice(index + 1).findIndex((other) =>
      other.dates.length > 0 && !other.dates.includes(meetingDate));
    const end = following < 0 ? pages.length : index + 1 + following;
    const proceedingsSlice = pages.slice(index, end);
    if (proceedingsSlice.some((page) => {
      const normalized = page.content.replace(/\s+/g, " ");
      return PROCEEDINGS.test(normalized) || ANNOTATED_CALL.test(normalized) || RECORDED_MOTION.test(normalized) ||
        MEMBER_ADJOURNMENT.test(normalized) || RECORDED_CLOCK.test(normalized) || PRESIDING_TIMED_ACTION.test(normalized);
    })) {
      let sittingStart = 0;
      for (let prev = index - 1; prev >= 0; prev--) {
        const other = requireIndex(headings, prev, "prior minutes heading");
        if (other.dates.length > 0) {
          sittingStart = prev + 1;
          break;
        }
      }
      return result(MinutesContentReason.Verified, dates, heading.page.pageNumber, pages.slice(sittingStart, end));
    }
  }
  if (dates.length > 0 && !dates.includes(meetingDate)) return result(MinutesContentReason.WrongDate, dates);
  return result(MinutesContentReason.Review, dates);
}

export function assessMinutesContent(
  extracted: readonly MinutesContentPage[],
  expectedPageCount: number,
  meetingDate: string,
): MinutesContentAssessment {
  return assessMinutesSlice(extracted, expectedPageCount, meetingDate).assessment;
}

export function assessMinutesContentWithSittings(
  extracted: readonly MinutesContentPage[],
  expectedPageCount: number,
  meetingDate: string,
): MinutesContentWithSittings {
  const { assessment, slice } = assessMinutesSlice(extracted, expectedPageCount, meetingDate);
  return Object.freeze({
    ...assessment,
    recordedSittings: slice === null ? null : recordedMinutesSittings(slice),
    recordedCallTime: slice === null ? null : recordedMinutesCallTime(slice),
  });
}
