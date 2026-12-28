import { AttachmentKind } from "../meeting-types/attachment-kind.js";
import type { ParsedAgendaItem } from "../meeting-types/agenda-item.js";
import { MeetingType, meetingTypeNamed } from "./meeting-type.js";
import {
  datesNamingSession,
  extractCompactShortDates,
  extractDatesBefore,
  extractDatesWithTitleYear,
  extractIsoDates,
  extractMinutesCodeDates,
} from "./minutes-file-dates.js";

export interface MinutesApprovalFile {

  readonly name: string;

  readonly url: string;

  readonly holdsMinutes: boolean;
}

export interface MinutesApproval {

  readonly title: string;

  readonly files: readonly MinutesApprovalFile[];
}

interface PublishedMinutesFile {

  readonly name: string;

  readonly url: string;

  readonly kind: AttachmentKind;
}

export const PLAIN_MINUTES_KINDS: ReadonlySet<AttachmentKind> = new Set([AttachmentKind.Document, AttachmentKind.Other]);

const MINUTES_SPELLINGS: readonly string[] = Object.freeze(["minutes", "mintues", "minues"]);

export const MINUTES_SPELLING_PATTERN: string = MINUTES_SPELLINGS.join("|");

export function namesMinutes(text: string): boolean {
  return MINUTES_SPELLINGS.some((spelling) => _holdsWord(text, spelling));
}

export function plainMinutesFiles(files: readonly PublishedMinutesFile[]): readonly MinutesApprovalFile[] {
  return files
    .filter((file) => PLAIN_MINUTES_KINDS.has(file.kind))
    .map((file) => ({ name: file.name, url: file.url, holdsMinutes: namesMinutes(file.name) }));
}

function _titleDates(title: string, approvedOn: string | null): readonly string[] {
  const explicit = extractIsoDates(title);
  if (explicit.length === 0) return approvedOn === null ? [] : extractDatesBefore(title, approvedOn);
  return [...new Set([...explicit, ...extractDatesWithTitleYear(title, title)])];
}

export function fileDates(file: MinutesApprovalFile, approvalTitle: string, approvedOn: string | null): readonly string[] {
  const coded = extractMinutesCodeDates(file.name);
  if (coded.length > 0) return coded;
  const written = extractIsoDates(file.name);
  if (written.length > 0) return written;
  const withTitleYear = extractDatesWithTitleYear(file.name, approvalTitle);
  if (withTitleYear.length > 0) return withTitleYear;
  const before = approvedOn === null ? [] : extractDatesBefore(file.name, approvedOn);
  if (before.length > 0) return before;
  const compactShort = extractCompactShortDates(file.name);
  if (compactShort.length > 0) return compactShort;
  if (!file.holdsMinutes) return [];
  const titleDates = _titleDates(approvalTitle, approvedOn);
  if (titleDates.length === 0) return [];
  const session = meetingTypeNamed(file.name);
  if (session === null || titleDates.length < 2) return titleDates;
  const named = datesNamingSession(approvalTitle, session);
  return named === null || named.length === 0 ? titleDates : named;
}

export function minutesDates(
  file: MinutesApprovalFile,
  approvalTitle: string,
  meetingDates: ReadonlySet<string>,
  approvedOn: string | null,
): readonly string[] {
  return fileDates(file, approvalTitle, approvedOn).filter((date) => meetingDates.has(date));
}

function _minutesDate(
  file: MinutesApprovalFile,
  approvalTitle: string,
  meetingDates: ReadonlySet<string>,
  approvedOn: string | null,
): string | null {
  const [only, second] = minutesDates(file, approvalTitle, meetingDates, approvedOn);
  return only !== undefined && second === undefined ? only : null;
}

export function buildMinutesFilesByDate(
  approvals: readonly MinutesApproval[],
  meetingDates: ReadonlySet<string>,
  approvedOn: string | null,
): ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]> {
  const out = new Map<string, [MinutesApprovalFile, ...MinutesApprovalFile[]]>();
  for (const approval of approvals) {
    for (const file of approval.files) {
      const date = _minutesDate(file, approval.title, meetingDates, approvedOn);
      if (date === null) continue;
      const files = out.get(date);
      if (files === undefined) out.set(date, [file]);
      else files.push(file);
    }
  }
  return out;
}

export const MINUTES_APPROVAL_TITLE: RegExp = new RegExp(`\\b(?:${MINUTES_SPELLING_PATTERN})\\b`, "i");

const _WORD_CHARACTER: RegExp = /[a-z0-9]/;

export interface MinutesApprovalDeclarations {

  readonly otherBodyNames: readonly string[];

  readonly loneStaffReportHoldsMinutes: boolean;
}

export const NO_MINUTES_APPROVAL_DECLARATIONS: MinutesApprovalDeclarations = Object.freeze({
  otherBodyNames: [],
  loneStaffReportHoldsMinutes: false,
});

export enum LoneMinutesReport {

  Minutes = "minutes",

  CoverMemo = "cover-memo",
}

export interface MinutesApprovalSource {

  readonly minutesOtherBodyNames: readonly string[];

  readonly loneMinutesReport: LoneMinutesReport;
}

export function minutesApprovalDeclarations(source: MinutesApprovalSource): MinutesApprovalDeclarations {
  return {
    otherBodyNames: source.minutesOtherBodyNames,
    loneStaffReportHoldsMinutes: source.loneMinutesReport === LoneMinutesReport.Minutes,
  };
}

function _holdsWord(text: string, word: string): boolean {
  const haystack = text.toLowerCase();
  const needle = word.toLowerCase();
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    const before = haystack.charAt(at - 1);
    const after = haystack.charAt(at + needle.length);
    if (!_WORD_CHARACTER.test(before) && !_WORD_CHARACTER.test(after)) return true;
  }
  return false;
}

export function namesOtherBody(text: string, names: readonly string[]): boolean {
  return names.some((name) => _holdsWord(text, name));
}

export interface MinutesApprovalAttachment {

  readonly title: string;

  readonly url: string;

  readonly attachmentType: AttachmentKind;
}

export interface MinutesApprovalItem {

  readonly title: string;

  readonly section: string | null;

  readonly description: string | null;

  readonly attachments: readonly MinutesApprovalAttachment[];
}

export function approvalDating(item: MinutesApprovalItem): string {
  return item.description === null || extractIsoDates(item.title).length > 0
    ? item.title
    : `${item.title} ${item.description}`;
}

function _ownApproval(item: MinutesApprovalItem, declarations: MinutesApprovalDeclarations): MinutesApproval | null {
  const namesOther = (text: string): boolean => namesOtherBody(text, declarations.otherBodyNames);
  if (!MINUTES_APPROVAL_TITLE.test(item.title) || namesOther(item.title) || namesOther(item.section ?? "")) {
    return null;
  }
  const own = item.attachments.filter((a) => !namesOther(a.title));
  const plain = plainMinutesFiles(own.map((a) => ({ name: a.title, url: a.url, kind: a.attachmentType })));
  const [only, ...rest] = own;
  const lone =
    plain.length === 0 &&
    declarations.loneStaffReportHoldsMinutes &&
    only !== undefined &&
    rest.length === 0 &&
    only.attachmentType === AttachmentKind.StaffReport;
  return { title: approvalDating(item), files: lone ? [{ name: only.title, url: only.url, holdsMinutes: true }] : plain };
}

export function minutesApprovalsOfItems(
  items: readonly MinutesApprovalItem[],
  declarations: MinutesApprovalDeclarations,
): readonly MinutesApproval[] {
  return items.flatMap((item) => {
    const approval = _ownApproval(item, declarations);
    return approval === null ? [] : [approval];
  });
}

export function minutesApprovalsOfParsedItems(
  items: readonly ParsedAgendaItem[],
  declarations: MinutesApprovalDeclarations,
): readonly MinutesApproval[] {
  return minutesApprovalsOfItems(
    items.map((item) => ({ ...item, attachments: item.attachments.filter((attachment) => attachment.pages === null) })),
    declarations,
  );
}

const _ALSO_NAMED_AS: Readonly<Partial<Record<MeetingType, MeetingType>>> = Object.freeze({
  [MeetingType.StudySession]: MeetingType.Special,
  [MeetingType.Special]: MeetingType.StudySession,
});

export function minutesUrlForSession(
  minutesByDate: ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]>,
  date: string,
  type: MeetingType,
): string | null {
  const files = minutesByDate.get(date);
  if (files === undefined || type === MeetingType.Cancelled) return null;
  const named = (kind: MeetingType | null | undefined): MinutesApprovalFile | undefined =>
    kind === undefined ? undefined : files.find((file) => meetingTypeNamed(file.name) === kind);
  const chosen =
    named(type) ?? named(_ALSO_NAMED_AS[type]) ?? (type === MeetingType.ClosedSession ? undefined : named(null));
  return chosen === undefined ? null : chosen.url;
}
