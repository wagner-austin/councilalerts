import {
  requireRecord,
  requireArrayOf,
  requireBoolean,
  requireMatchGroup,
  requireString,
  joinIsoDate,
  MONTH_NAMES,
} from "@councilalerts/shared";
import { servedLink } from "@councilalerts/civic-sources";

export enum AgendaLinkPublishStatus {

  Draft = "draft",

  Review = "review",

  Published = "published",

  Adjourned = "adjourned",

  Completed = "completed",

  Minutes = "minutes",

  Canceled = "canceled",
}

export interface AgendaLinkMeeting {

  readonly id: string;

  readonly board: string;

  readonly meetingType: string;

  readonly status: AgendaLinkPublishStatus;

  readonly date: string;

  readonly isRevised: boolean;

  readonly agendaPdfUrl: string | null;

  readonly agendaPacketUrl: string | null;

  readonly minutesPdfUrl: string | null;

  readonly videoUrl: string | null;
}

const SCHEDULE_PATTERN = /^[A-Z][a-z]+, ([A-Z][a-z]+ \d{1,2}, \d{4}), \d{1,2}:\d{2} [AP]M$/;

const LONG_DATE_PATTERN = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/;

const STATUSES: ReadonlySet<string> = new Set(Object.values(AgendaLinkPublishStatus));

function isPublishStatus(value: string): value is AgendaLinkPublishStatus {
  return STATUSES.has(value);
}

export function agendaLinkLongDate(text: string, field: string): string {
  const match = LONG_DATE_PATTERN.exec(text);
  const month = match === null ? 0 : MONTH_NAMES.indexOf(requireMatchGroup(match, 1)) + 1;
  if (match === null || month === 0) {
    throw new Error(`AGENDALINK_DATE_UNREADABLE: ${field} is "${text}"`);
  }
  return joinIsoDate(requireMatchGroup(match, 3), month, requireMatchGroup(match, 2));
}

export function agendaLinkScheduleDate(scheduleDate: string, field: string): string {
  const match = SCHEDULE_PATTERN.exec(scheduleDate);
  if (match === null) {
    throw new Error(`AGENDALINK_SCHEDULE_UNREADABLE: ${field} is "${scheduleDate}"`);
  }
  return agendaLinkLongDate(requireMatchGroup(match, 1), field);
}

function linkOf(r: Readonly<Record<string, unknown>>, key: string, field: string): string | null {
  const value = r[key];
  return servedLink(value === undefined || value === null ? null : requireString(value, `${field}.${key}`));
}

export function decodeAgendaLinkMeetings(raw: unknown, client: string): readonly AgendaLinkMeeting[] {
  return Object.freeze(
    requireArrayOf(raw, `${client} agendas`, (value, field): AgendaLinkMeeting => {
      const r = requireRecord(value, field);
      const status = requireString(r["publishStatus"], `${field}.publishStatus`);
      if (!isPublishStatus(status)) {
        throw new Error(`AGENDALINK_STATUS_UNKNOWN: ${field}.publishStatus is "${status}"`);
      }
      return {
        id: requireString(r["_id"], `${field}._id`),
        board: requireString(requireRecord(r["department"], `${field}.department`)["name"], `${field}.department.name`).trim(),
        meetingType: requireString(r["meetingType"], `${field}.meetingType`).trim(),
        status,
        date: agendaLinkScheduleDate(requireString(r["scheduleDate"], `${field}.scheduleDate`), `${field}.scheduleDate`),
        isRevised: requireBoolean(r["isRevised"], `${field}.isRevised`),
        agendaPdfUrl: linkOf(r, "agendaPdfUrl", field),
        agendaPacketUrl: linkOf(r, "agendaPacketUrl", field),
        minutesPdfUrl: linkOf(r, "minutesPdfUrl", field),
        videoUrl: linkOf(r, "videoUrl", field),
      };
    }),
  );
}
