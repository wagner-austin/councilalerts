import {
  requireRecord,
  requireArrayOf,
  requireMatchGroup,
  requireNullableString,
  requireString,
} from "@councilalerts/shared";
import { normalizeMeetingLocation } from "@councilalerts/civic-sources";

const MEETING_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const START_DATE_PATTERN = /^(\d{4})\/(\d{2})\/(\d{2}) ([01]\d|2[0-3]):([0-5]\d):[0-5]\d$/;

export interface EScribeDocument {

  readonly type: string;

  readonly format: string;

  readonly title: string;

  readonly href: string;
}

export interface EScribeMeeting {

  readonly id: string;

  readonly meetingType: string;

  readonly startDate: string;

  readonly date: string;

  readonly startTime: string;

  readonly location: string | null;

  readonly documents: readonly EScribeDocument[];
}

function decodeDocument(raw: unknown, field: string): EScribeDocument {
  const record = requireRecord(raw, field);
  return {
    type: requireString(record["Type"], `${field}.Type`),
    format: requireString(record["Format"], `${field}.Format`),
    title: requireString(record["Title"], `${field}.Title`),
    href: requireString(record["Url"], `${field}.Url`),
  };
}

function decodeMeeting(raw: unknown, field: string): EScribeMeeting {
  const record = requireRecord(raw, field);
  const id = requireString(record["ID"], `${field}.ID`);
  if (!MEETING_ID_PATTERN.test(id)) {
    throw new Error(`${field}.ID must be a GUID, got "${id}"`);
  }
  const startDate = requireString(record["StartDate"], `${field}.StartDate`);
  const parts = START_DATE_PATTERN.exec(startDate);
  if (parts === null) {
    throw new Error(`${field}.StartDate must be YYYY/MM/DD HH:MM:SS, got "${startDate}"`);
  }
  return {
    id,
    meetingType: requireString(record["MeetingType"], `${field}.MeetingType`),
    startDate,
    date: parts.slice(1, 4).join("-"),
    startTime: `${requireMatchGroup(parts, 4)}:${requireMatchGroup(parts, 5)}`,
    location: normalizeMeetingLocation(requireNullableString(record["Location"], `${field}.Location`)),
    documents: requireArrayOf(record["MeetingDocumentLink"], `${field}.MeetingDocumentLink`, decodeDocument),
  };
}

export function decodeEScribeCalendar(raw: unknown): readonly EScribeMeeting[] {
  return requireArrayOf(requireRecord(raw, "GetCalendarMeetings")["d"], "GetCalendarMeetings.d", decodeMeeting);
}
