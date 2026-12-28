export enum AttachmentKind {
  StaffReport = "staff_report",
  Resolution = "resolution",
  Correspondence = "correspondence",
  Presentation = "presentation",
  Spreadsheet = "spreadsheet",
  Document = "document",
  Image = "image",
  Audio = "audio",
  Video = "video",
  Other = "other",
}

const NOTICE_POSTING_PREFIX: string =
  "(?:NOTICE|ORDER) OF ADJOURNMENT|NOTICE OF (?:CANCELLATION|CONTINUANCE|RESCHEDULE)";

export const NOTICE_POSTING_NAME_PATTERN: RegExp = new RegExp(`^${NOTICE_POSTING_PREFIX}`, "i");

export const PROCEDURAL_NOTICE_NAME_PATTERN: RegExp = new RegExp(
  `^(${NOTICE_POSTING_PREFIX}|AMENDMENT TO|ADDENDUM TO|REVISED AGENDA)`,
  "i",
);

export function isNoticePosting(name: string): boolean {
  return NOTICE_POSTING_NAME_PATTERN.test(name.trim());
}

export function isProceduralNotice(name: string): boolean {
  return PROCEDURAL_NOTICE_NAME_PATTERN.test(name.trim());
}

export function isProceduralNoticeMeeting(
  name: string,
  agendaItemCount: number,
): boolean {
  return agendaItemCount === 0 && isProceduralNotice(name);
}
