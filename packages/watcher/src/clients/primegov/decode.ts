import {
  requireRecord,
  requireArrayOf,
  requireNumber,
  requireString,
  requireNullableString,
} from "@councilalerts/shared";
import { normalizeMeetingLocation, servedLink } from "@councilalerts/civic-sources";

export const PRIMEGOV_OUTPUT_PDF = 1;

export const PRIMEGOV_OUTPUT_HTML = 3;

const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d/;

export interface PrimeGovDocument {

  readonly id: number;

  readonly templateId: number;

  readonly templateName: string;

  readonly compileOutputType: number;
}

export interface PrimeGovMeeting {

  readonly id: number;

  readonly committeeId: number;

  readonly dateTime: string;

  readonly title: string;

  readonly location: string | null;

  readonly videoUrl: string | null;

  readonly documents: readonly PrimeGovDocument[];
}

function decodeDocument(raw: unknown, field: string): PrimeGovDocument {
  const record = requireRecord(raw, field);
  return {
    id: requireNumber(record["id"], `${field}.id`),
    templateId: requireNumber(record["templateId"], `${field}.templateId`),
    templateName: requireString(record["templateName"], `${field}.templateName`),
    compileOutputType: requireNumber(record["compileOutputType"], `${field}.compileOutputType`),
  };
}

function decodeLocation(raw: unknown, field: string): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  return normalizeMeetingLocation(requireString(raw, field));
}

function decodeMeeting(raw: unknown, field: string): PrimeGovMeeting {
  const record = requireRecord(raw, field);
  const dateTime = requireString(record["dateTime"], `${field}.dateTime`);
  if (!DATE_TIME_PATTERN.test(dateTime)) {
    throw new Error(`${field}.dateTime must begin YYYY-MM-DDTHH:MM:SS, got "${dateTime}"`);
  }
  return {
    id: requireNumber(record["id"], `${field}.id`),
    committeeId: requireNumber(record["committeeId"], `${field}.committeeId`),
    dateTime,
    title: requireString(record["title"], `${field}.title`),
    location: decodeLocation(record["location"], `${field}.location`),
    videoUrl: servedLink(requireNullableString(record["videoUrl"], `${field}.videoUrl`)),
    documents: requireArrayOf(record["documentList"], `${field}.documentList`, decodeDocument),
  };
}

export function decodePrimeGovMeetings(raw: unknown, label: string): readonly PrimeGovMeeting[] {
  return requireArrayOf(raw, label, decodeMeeting);
}

export function decodePrimeGovArchivedYears(raw: unknown): readonly number[] {
  return requireArrayOf(raw, "GetArchivedMeetingYears", requireNumber);
}
