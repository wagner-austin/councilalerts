import { AttachmentKind } from "@councilalerts/civic-sources";

const COUNCIL_REPORT_NUMBER: RegExp = /\b[a-z]{2,4}-[a-z][a-z ]*-\d{2}-\d{2,4}\b/i;

const STAFF_REPORT_SUFFIX: RegExp = /(?:^|[\s_.-])sr(?:\.pdf)?$/i;

const STAFF_OR_AGENDA_REPORT: RegExp = /\bstaff\s+report|\bagenda\s+report\b/i;

const HEAD_ORDINANCE_OR_RESOLUTION: RegExp =
  /^(?:(?:attachment|attach|att|exhibit|exh)\.?\s*#?\s*[0-9a-z]{0,3}\s*(?:[-:]\s*|\s+))?(?:(?:res|reso|ord)\.?\s+nos?\b|(?:draft\s+|proposed\s+)?ordinance\b(?!.*exhibit))/i;

const SLIDES_WORD: RegExp = /\bslides\b/i;

const TITLE_PPT_EXTENSION: RegExp = /\.pptx?$/i;

const EMAIL_WORD: RegExp = /\be-?mail(?:s|ed)?\b/i;

export function classifyAttachment(title: string, url: string): AttachmentKind {
  const titleLower = title.toLowerCase();
  const urlLower = url.toLowerCase();
  const urlPath = urlLower.replace(/[?#].*$/, "");

  if (urlPath.endsWith(".pptx") || urlPath.endsWith(".ppt")) {
    return AttachmentKind.Presentation;
  }
  if (urlPath.endsWith(".xlsx") || urlPath.endsWith(".xls") || urlPath.endsWith(".csv")) {
    return AttachmentKind.Spreadsheet;
  }
  if (
    urlPath.endsWith(".png") ||
    urlPath.endsWith(".jpg") ||
    urlPath.endsWith(".jpeg") ||
    urlPath.endsWith(".gif")
  ) {
    return AttachmentKind.Image;
  }
  if (urlPath.endsWith(".mp3") || urlPath.endsWith(".wav") || urlPath.endsWith(".m4a")) {
    return AttachmentKind.Audio;
  }

  if (TITLE_PPT_EXTENSION.test(titleLower)) {
    return AttachmentKind.Presentation;
  }
  if (titleLower.includes("spreadsheet") || titleLower.includes("excel")) {
    return AttachmentKind.Spreadsheet;
  }
  const isStaffOrAgendaReport = STAFF_OR_AGENDA_REPORT.test(titleLower);
  if (
    !isStaffOrAgendaReport &&
    (titleLower.includes("powerpoint") || titleLower.includes("presentation") || SLIDES_WORD.test(titleLower))
  ) {
    return AttachmentKind.Presentation;
  }

  if (
    isStaffOrAgendaReport ||
    urlLower.includes("staff-report") ||
    COUNCIL_REPORT_NUMBER.test(title) ||
    STAFF_REPORT_SUFFIX.test(title)
  ) {
    return AttachmentKind.StaffReport;
  }
  if (titleLower.includes("resolution") || HEAD_ORDINANCE_OR_RESOLUTION.test(title)) {
    return AttachmentKind.Resolution;
  }
  if (
    titleLower.includes("correspondence") ||
    titleLower.includes("letter") ||
    titleLower.includes("comment") ||
    EMAIL_WORD.test(titleLower)
  ) {
    return AttachmentKind.Correspondence;
  }

  if (urlPath.endsWith(".docx") || urlPath.endsWith(".doc") || titleLower.includes("word doc")) {
    return AttachmentKind.Document;
  }

  if (urlLower.includes("metaviewer")) {
    return AttachmentKind.StaffReport;
  }

  return AttachmentKind.Other;
}
