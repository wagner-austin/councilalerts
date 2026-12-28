import { resolveCategoryLabels } from "./category-labels.js";
import { MONTH_NAMES } from "./validation/dates.js";

export const DOCUMENT_TITLE_MAX_LENGTH: number = 500;

const MEETING_LEVEL_DOC_TYPES: ReadonlySet<string> = new Set([
  "agenda",
  "minutes",
  "transcript",
]);

const ATTACHMENT_DOC_TYPES: ReadonlySet<string> = new Set([
  "attachment",
  "staff-report",
]);

const FILE_EXTENSION_PATTERN: RegExp = /\.(pdf|docx?|pptx?|xlsx?|txt|rtf|csv)\s*$/i;

const KEYWORDS_TAIL_PATTERN: RegExp = /\s+-\s+KEYWORDS:.*$/i;

const LINK_AFFORDANCE_PATTERN: RegExp = /\(\s*open in new window\s*\)/gi;

const MEETING_NAME_QUALIFIERS: ReadonlyArray<
  readonly [label: string, pattern: RegExp]
> = Object.freeze([
  ["Canceled", /CANCEL/i],
  ["Special", /SPECIAL/i],
  ["Adjourned", /ADJOURNED/i],
  ["Joint", /JOINT/i],
  ["Organizational", /ORGANIZATIONAL/i],
  ["Emergency", /EMERGENCY/i],
  ["Closed Session", /CLOSED\s+SESSION/i],
  ["Workshop", /WORKSHOP/i],
  ["Study Session", /STUDY\s+SESSION/i],
]);

export function formatMeetingDateHuman(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const month = MONTH_NAMES[Number(parts[1]) - 1];
  if (month === undefined) return iso;
  const day = Number(parts[2]);
  if (Number.isNaN(day) || day < 1 || day > 31) return iso;
  const suffix =
    day % 10 === 1 && day !== 11 ? "st"
      : day % 10 === 2 && day !== 12 ? "nd"
        : day % 10 === 3 && day !== 13 ? "rd"
          : "th";
  return `${month} ${String(day)}${suffix}, ${parts[0]}`;
}

export function cleanDocumentLabel(raw: string): string {
  return raw
    .replace(KEYWORDS_TAIL_PATTERN, "")
    .replace(LINK_AFFORDANCE_PATTERN, " ")
    .replace(FILE_EXTENSION_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function meetingNameQualifier(meetingName: string): string {
  const matched: string[] = [];
  for (const [label, pattern] of MEETING_NAME_QUALIFIERS) {
    if (pattern.test(meetingName)) matched.push(label);
  }
  return matched.length === 0 ? "" : ` (${matched.join("/")})`;
}

function _labelRedundantWithItemNumber(label: string, itemNumber: string): boolean {
  const upper = label.toUpperCase();
  return upper === itemNumber.toUpperCase() || upper === `ITEM ${itemNumber.toUpperCase()}`;
}

export interface NormalizeDocumentTitleParams {

  readonly category: string;

  readonly rawTitle: string;

  readonly meetingDate: string;
  readonly agendaItemNumber: string;

  readonly meetingName: string;
}

export function normalizeDocumentTitle(params: NormalizeDocumentTitleParams): string {
  const labels = resolveCategoryLabels(params.category);
  const docType = params.category.slice(params.category.lastIndexOf(".") + 1);
  const prefix = `${labels.jurisdictionLabel} ${labels.bodyLabel}`.trim();
  const dateHuman =
    params.meetingDate.length > 0 ? formatMeetingDateHuman(params.meetingDate) : "";

  if (MEETING_LEVEL_DOC_TYPES.has(docType)) {
    const qualifierSource =
      params.meetingName.length > 0 ? params.meetingName : params.rawTitle;
    const qualifier = meetingNameQualifier(qualifierSource);
    const datePart = dateHuman.length > 0 ? ` — ${dateHuman}` : "";
    return `${prefix} — ${labels.docTypeLabel}${datePart}${qualifier}`.slice(
      0,
      DOCUMENT_TITLE_MAX_LENGTH,
    );
  }

  if (ATTACHMENT_DOC_TYPES.has(docType)) {
    const label = cleanDocumentLabel(params.rawTitle);
    const itemNumber = params.agendaItemNumber.trim();
    const datePart = dateHuman.length > 0 ? ` — ${dateHuman}` : "";
    const hasUsefulLabel =
      label.length > 0 &&
      (itemNumber.length === 0 || !_labelRedundantWithItemNumber(label, itemNumber));
    let tail: string;
    if (itemNumber.length > 0 && hasUsefulLabel) {
      tail = `Item ${itemNumber}: ${label}`;
    } else if (itemNumber.length > 0) {
      tail = `Item ${itemNumber}`;
    } else if (hasUsefulLabel) {
      tail = label;
    } else {
      tail = labels.docTypeLabel;
    }
    return `${prefix}${datePart} — ${tail}`.slice(0, DOCUMENT_TITLE_MAX_LENGTH);
  }

  const cleaned = cleanDocumentLabel(params.rawTitle);
  if (cleaned.length === 0) {
    return `${prefix} — ${labels.docTypeLabel}`.slice(0, DOCUMENT_TITLE_MAX_LENGTH);
  }
  return cleaned.slice(0, DOCUMENT_TITLE_MAX_LENGTH);
}

export interface DocumentTitleParts {

  readonly heading: string;

  readonly agendaItem: string | null;
}

const ITEM_OPENING: string = "Item ";

const ITEM_LABEL_SEPARATOR: string = ": ";

const ITEM_ONLY_PATTERN: RegExp = /^Item \S+$/u;

export function splitDocumentTitle(
  title: string,
  category: string,
  meetingDate: string | null,
): DocumentTitleParts {
  const labels = resolveCategoryLabels(category);
  const docType = category.slice(category.lastIndexOf(".") + 1);
  const datePart = meetingDate === null ? "" : ` — ${formatMeetingDateHuman(meetingDate)}`;
  const prefix = `${`${labels.jurisdictionLabel} ${labels.bodyLabel}`.trim()}${datePart} — `;
  if (!ATTACHMENT_DOC_TYPES.has(docType) || !title.startsWith(prefix)) {
    return { heading: title, agendaItem: null };
  }
  const tail = title.slice(prefix.length);
  const separator = tail.indexOf(ITEM_LABEL_SEPARATOR);
  if (tail.startsWith(ITEM_OPENING) && separator > ITEM_OPENING.length) {
    return {
      heading: tail.slice(separator + ITEM_LABEL_SEPARATOR.length),
      agendaItem: tail.slice(ITEM_OPENING.length, separator),
    };
  }

  return ITEM_ONLY_PATTERN.test(tail)
    ? { heading: title, agendaItem: null }
    : { heading: tail, agendaItem: null };
}
