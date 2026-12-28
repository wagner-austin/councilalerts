import {
  requireBoolean,
  requireDate,
  requireMatchGroup,
  requireNumber,
  requireString,
  requireUuid,
} from "@councilalerts/shared";
import { requireNullableNonBlankText } from "@councilalerts/civic-sources";

const PG_WALL_CLOCK_TIME_PATTERN: RegExp = /^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/;

export function decodePgWallClockTime(value: unknown, field: string): string {
  const raw = requireString(value, field);
  const match = PG_WALL_CLOCK_TIME_PATTERN.exec(raw);
  if (match === null) {
    throw new Error(
      `${field} must be a 24-hour HH:MM or HH:MM:00 time, got ${JSON.stringify(raw)}`,
    );
  }
  return `${requireMatchGroup(match, 1)}:${requireMatchGroup(match, 2)}`;
}

export interface RawMtgMeetingRow {
  readonly id: unknown;
  readonly body_id: unknown;
  readonly date: unknown;
  readonly start_time: unknown;
  readonly location: unknown;
  readonly meeting_type: unknown;
  readonly name: unknown;
  readonly agenda_url: unknown;
  readonly agenda_extract_url: unknown;
  readonly minutes_url: unknown;
  readonly video_url: unknown;
  readonly agenda_status: unknown;
  readonly minutes_content: unknown;
  readonly scraped_at: unknown;
  readonly transcript_vault_id: unknown;
  readonly minutes_vault_id: unknown;
  readonly agenda_doc_id: unknown;

  readonly is_primary: unknown;
}

export interface MtgMeeting {
  readonly id: number;
  readonly bodyId: number;

  readonly date: Date;

  readonly startTime: string | null;

  readonly location: string | null;
  readonly meetingType: string;
  readonly name: string;
  readonly agendaUrl: string | null;
  readonly agendaExtractUrl: string | null;
  readonly minutesUrl: string | null;
  readonly videoUrl: string | null;

  readonly agendaStatus: string;
  readonly minutesContent: string | null;
  readonly scrapedAt: Date;

  readonly transcriptVaultId: string | null;

  readonly minutesVaultId: string | null;

  readonly agendaDocId: string | null;

  readonly isPrimary: boolean;
}

export function decodeMtgMeeting(row: RawMtgMeetingRow): MtgMeeting {
  return {
    id: requireNumber(row.id, "mtg_meetings.id"),
    bodyId: requireNumber(row.body_id, "mtg_meetings.body_id"),
    date: requireDate(row.date, "mtg_meetings.date"),
    startTime: row.start_time === null
      ? null
      : decodePgWallClockTime(row.start_time, "mtg_meetings.start_time"),
    location: requireNullableNonBlankText(row.location, "mtg_meetings.location"),
    meetingType: requireString(row.meeting_type, "mtg_meetings.meeting_type"),
    name: requireString(row.name, "mtg_meetings.name"),
    agendaUrl: row.agenda_url === null
      ? null
      : requireString(row.agenda_url, "mtg_meetings.agenda_url"),
    agendaExtractUrl: row.agenda_extract_url === null
      ? null
      : requireString(row.agenda_extract_url, "mtg_meetings.agenda_extract_url"),
    minutesUrl: row.minutes_url === null
      ? null
      : requireString(row.minutes_url, "mtg_meetings.minutes_url"),
    videoUrl: row.video_url === null
      ? null
      : requireString(row.video_url, "mtg_meetings.video_url"),
    agendaStatus: requireString(row.agenda_status, "mtg_meetings.agenda_status"),
    minutesContent: row.minutes_content === null
      ? null
      : requireString(row.minutes_content, "mtg_meetings.minutes_content"),
    scrapedAt: requireDate(row.scraped_at, "mtg_meetings.scraped_at"),
    transcriptVaultId: row.transcript_vault_id === null
      ? null
      : requireUuid(row.transcript_vault_id, "mtg_meetings.transcript_vault_id"),
    minutesVaultId: row.minutes_vault_id === null
      ? null
      : requireUuid(row.minutes_vault_id, "mtg_meetings.minutes_vault_id"),
    agendaDocId: row.agenda_doc_id === null
      ? null
      : requireUuid(row.agenda_doc_id, "mtg_meetings.agenda_doc_id"),
    isPrimary: requireBoolean(row.is_primary, "mtg_meetings.is_primary"),
  };
}
