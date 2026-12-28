import type { ScorecardException } from "../src/city-scorecard-exceptions.js";
import { ScorecardMeasure } from "../src/city-scorecard-measures.js";

const MIN_REASON: number = 20;

enum SubjectKind {

  MeetingDate = "meeting-date",

  Year = "year",

  AttachmentUrl = "attachment-url",

  Watcher = "watcher",
}

const SUBJECT_KIND: Readonly<Record<ScorecardMeasure, SubjectKind | null>> = Object.freeze({
  [ScorecardMeasure.Listing]: SubjectKind.Watcher,
  [ScorecardMeasure.YearsCovered]: SubjectKind.Year,
  [ScorecardMeasure.AgendaItems]: SubjectKind.MeetingDate,
  [ScorecardMeasure.Agendas]: SubjectKind.MeetingDate,
  [ScorecardMeasure.Minutes]: SubjectKind.MeetingDate,
  [ScorecardMeasure.Attachments]: SubjectKind.AttachmentUrl,
  [ScorecardMeasure.AttachmentFiles]: SubjectKind.AttachmentUrl,
  [ScorecardMeasure.StaffReports]: SubjectKind.AttachmentUrl,
  [ScorecardMeasure.DocumentsPlaced]: SubjectKind.MeetingDate,
  [ScorecardMeasure.Recordings]: SubjectKind.Watcher,
  [ScorecardMeasure.Transcripts]: SubjectKind.MeetingDate,
  [ScorecardMeasure.LastRun]: null,
});

function isCalendarDay(text: string): boolean {
  const parsed = Date.parse(`${text}T00:00:00.000Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === text;
}

function isUtcInstant(text: string): boolean {
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) return false;
  const printed = new Date(parsed).toISOString();
  return printed === text || printed.replace(".000Z", "Z") === text;
}

function subjectFits(kind: SubjectKind, subject: string): boolean {
  switch (kind) {
    case SubjectKind.MeetingDate:
      return isCalendarDay(subject);
    case SubjectKind.Year:
      return /^\d{4}$/.test(subject);
    case SubjectKind.AttachmentUrl:
      return /^https?:\/\/\S+$/.test(subject);
    case SubjectKind.Watcher:
      return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(subject);
  }
}

export function listScorecardExceptionViolations(
  where: string,
  exceptions: readonly ScorecardException[],
): readonly string[] {
  const seen = new Set<string>();
  const violations: string[] = [];
  for (const exception of exceptions) {
    const label = `${where} ${exception.measure} '${exception.subject}'`;
    const kind = SUBJECT_KIND[exception.measure];
    if (kind === null) {
      violations.push(`SCORECARD_EXCEPTION_NOT_EXCUSABLE: ${label}: ${exception.measure} admits no exception`);
    } else if (!subjectFits(kind, exception.subject)) {
      violations.push(`SCORECARD_EXCEPTION_SUBJECT_SHAPE: ${label}: the subject must be a ${kind}`);
    }
    if (exception.reason.trim().length < MIN_REASON) {
      violations.push(
        `SCORECARD_EXCEPTION_REASON_SHORT: ${label}: the reason needs ${String(MIN_REASON)} characters`,
      );
    }
    if (!/^https:\/\/\S+$/.test(exception.evidenceUrl)) {
      violations.push(`SCORECARD_EXCEPTION_EVIDENCE_URL: ${label}: the evidence must be an https:// URL`);
    }
    if (!isUtcInstant(exception.measuredAt)) {
      violations.push(`SCORECARD_EXCEPTION_MEASURED_AT: ${label}: measuredAt must be an ISO 8601 UTC instant`);
    }
    const key = `${exception.measure}\u0000${exception.subject}`;
    if (seen.has(key)) {
      violations.push(`SCORECARD_EXCEPTION_DUPLICATE: ${label}: declared twice`);
    }
    seen.add(key);
  }
  return Object.freeze(violations);
}
