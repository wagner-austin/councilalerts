import { MeetingType, requireMeetingType } from "@councilalerts/civic-sources";
import {
  requireArrayOf,
  requireMember,
  requireNullableString,
  requireNumber,
  requireRecord,
  requireString,
} from "@councilalerts/shared";

export enum MeetingLinkRole {
  Agenda = "agenda",
  Minutes = "minutes",
  Transcript = "transcript",
  Attachment = "attachment",
}

export interface MeetingLinkAgendaItem {

  readonly id: number;

  readonly number: string | null;
  readonly title: string;
}

export interface MeetingSummary {

  readonly meetingId: number;

  readonly date: string;
  readonly meetingType: MeetingType;

  readonly meetingName: string;

  readonly jurisdiction: string;

  readonly body: string;
  readonly agendaUrl: string | null;
  readonly videoUrl: string | null;
}

export interface MeetingLink extends MeetingSummary {
  readonly role: MeetingLinkRole;

  readonly agendaItem: MeetingLinkAgendaItem | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function requireId(value: unknown, field: string): number {
  const id = requireNumber(value, field);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`${field} must be a positive integer, got ${String(id)}`);
  }
  return id;
}

function requireIsoDate(value: unknown, field: string): string {
  const text = requireString(value, field);
  if (!ISO_DATE.test(text)) {
    throw new Error(`${field} must be a YYYY-MM-DD date, got ${JSON.stringify(text)}`);
  }
  return text;
}

export function decodeMeetingLinkAgendaItem(value: unknown, field: string): MeetingLinkAgendaItem {
  const raw = requireRecord(value, field);
  const number = requireNullableString(raw["number"], `${field}.number`);
  if (number === "") {
    throw new Error(`${field}.number must be null when the agenda prints no number, not ""`);
  }
  return {
    id: requireId(raw["id"], `${field}.id`),
    number,
    title: requireString(raw["title"], `${field}.title`),
  };
}

export function decodeMeetingLink(value: unknown, field: string): MeetingLink {
  const raw = requireRecord(value, field);
  const role = requireMember(raw["role"], `${field}.role`, MeetingLinkRole);
  const item = raw["agendaItem"];
  if (role === MeetingLinkRole.Attachment && item === null) {
    throw new Error(`${field}.agendaItem must name the item an attachment is filed under`);
  }
  if (role !== MeetingLinkRole.Attachment && item !== null) {
    throw new Error(`${field}.agendaItem must be null for a ${role} link`);
  }
  return {
    ...decodeMeetingSummary(raw, field),
    role,
    agendaItem: item === null ? null : decodeMeetingLinkAgendaItem(item, `${field}.agendaItem`),
  };
}

export function decodeMeetingSummary(value: unknown, field: string): MeetingSummary {
  const raw = requireRecord(value, field);
  return {
    meetingId: requireId(raw["meetingId"], `${field}.meetingId`),
    date: requireIsoDate(raw["date"], `${field}.date`),
    meetingType: requireMeetingType(raw["meetingType"], `${field}.meetingType`),
    meetingName: requireString(raw["meetingName"], `${field}.meetingName`),
    jurisdiction: requireString(raw["jurisdiction"], `${field}.jurisdiction`),
    body: requireString(raw["body"], `${field}.body`),
    agendaUrl: requireNullableString(raw["agendaUrl"], `${field}.agendaUrl`),
    videoUrl: requireNullableString(raw["videoUrl"], `${field}.videoUrl`),
  };
}

export function decodeMeetingLinks(value: unknown, field: string): readonly MeetingLink[] {
  return requireArrayOf(value, field, decodeMeetingLink);
}
