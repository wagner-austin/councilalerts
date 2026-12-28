import { decodeHtmlEntities, joinIsoDate } from "@councilalerts/shared";

import type { OnBaseDocumentType } from "./download.js";
import type { OnBaseSearchPageMeeting } from "./search-page.js";
import { SEARCH_LIMIT_REGEX } from "./search.js";

export interface OnBaseMeetingRowPage {

  readonly meetings: readonly OnBaseSearchPageMeeting[];

  readonly searchLimitReached: boolean;
}

const MEETING_ROW = /<tr\b[^>]*\bclass="meeting-row"[^>]*\bdata-meeting-id="(\d+)"[^>]*>([\s\S]*?)<\/tr>/g;

const NAME_CELL = /data-sortable-type="mtgName">([^<]*)<\/td>/;

const TYPE_CELL = /data-sortable-type="mtgType">([^<]*)<\/td>/;

const TIME_CELL = /data-sortable-type="mtgTime"[^>]*\bdata-sortable-data="(\d+)"[^>]*>([^<]*)<\/td>/;

const DOCUMENT_ANCHOR = /\/Documents\/DownloadFile\/([^"?]+)\.pdf\?documentType=([12])(?:&amp;|&)meetingId=(\d+)/g;

const WALL_CLOCK = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2}) (AM|PM)$/;

const MAX_OFFSET_MINUTES = 14 * 60;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isoWithOffset(meetingId: number, wallClock: string, epochSeconds: number): string {
  const m = WALL_CLOCK.exec(wallClock.trim());
  if (m === null) {
    throw new Error(
      `ONBASE_ROW_TIME_UNPARSEABLE: OnBase meeting-row id=${String(meetingId)} time '${wallClock}' is not 'M/D/YYYY h:mm:ss AM|PM' (server contract drift)`,
    );
  }
  const [, month, day, year, hour12, minute, second, meridiem] = m;
  const hour = (Number(hour12) % 12) + (meridiem === "PM" ? 12 : 0);
  const wallAsUtcMs = Date.UTC(Number(year), Number(month) - 1, Number(day), hour, Number(minute), Number(second));
  const offsetMinutes = (wallAsUtcMs - epochSeconds * 1000) / 60_000;
  if (!Number.isInteger(offsetMinutes) || Math.abs(offsetMinutes) > MAX_OFFSET_MINUTES) {
    throw new Error(
      `ONBASE_ROW_TIME_OFFSET_INVALID: OnBase meeting-row id=${String(meetingId)} wall clock '${wallClock}' and epoch ${String(epochSeconds)} imply an offset of ${String(offsetMinutes)} minutes (server contract drift)`,
    );
  }
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(offsetMinutes);
  const date = joinIsoDate(Number(year), Number(month), Number(day));
  const time = `${pad2(hour)}:${minute}:${second}`;
  return `${date}T${time}${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

function requireCell(meetingId: number, rowHtml: string, pattern: RegExp, cell: string): string {
  const m = pattern.exec(rowHtml);

  const value = m === null ? "" : decodeHtmlEntities(String(m[1])).trim();
  if (value.length === 0) {
    throw new Error(
      `ONBASE_ROW_CELL_MISSING: OnBase meeting-row id=${String(meetingId)} has no ${cell} cell (server contract drift)`,
    );
  }
  return value;
}

function documentNames(meetingId: number, rowHtml: string): { readonly agenda: string; readonly minutes: string } {
  const names = new Map<OnBaseDocumentType, string>();
  for (const anchor of rowHtml.matchAll(DOCUMENT_ANCHOR)) {

    const uniqueName = String(anchor[1]);
    const anchorMeetingId = Number(String(anchor[3]));
    if (anchorMeetingId !== meetingId) {
      throw new Error(
        `ONBASE_ROW_FOREIGN_DOCUMENT: OnBase meeting-row id=${String(meetingId)} links a document of meeting ${String(anchorMeetingId)} (server contract drift)`,
      );
    }
    const documentType: OnBaseDocumentType = anchor[2] === "2" ? 2 : 1;
    const seen = names.get(documentType);
    if (seen !== undefined && seen !== uniqueName) {
      throw new Error(
        `ONBASE_ROW_DOCUMENT_AMBIGUOUS: OnBase meeting-row id=${String(meetingId)} links documentType=${String(documentType)} as both '${seen}' and '${uniqueName}'`,
      );
    }
    names.set(documentType, uniqueName);
  }
  return { agenda: names.get(1) ?? "", minutes: names.get(2) ?? "" };
}

export function decodeOnBaseMeetingRows(html: string): OnBaseMeetingRowPage {
  const meetings: OnBaseSearchPageMeeting[] = [];
  for (const row of html.matchAll(MEETING_ROW)) {

    const id = Number(String(row[1]));
    const rowHtml = String(row[2]);
    const name = requireCell(id, rowHtml, NAME_CELL, "mtgName");
    const meetingTypeName = requireCell(id, rowHtml, TYPE_CELL, "mtgType");
    const time = TIME_CELL.exec(rowHtml);
    if (time === null) {
      throw new Error(
        `ONBASE_ROW_CELL_MISSING: OnBase meeting-row id=${String(id)} has no mtgTime cell with an epoch (server contract drift)`,
      );
    }
    const docs = documentNames(id, rowHtml);
    meetings.push(
      Object.freeze({
        id,
        name,
        meetingTypeName,
        time: isoWithOffset(id, String(time[2]), Number(String(time[1]))),
        isAgendaAvailable: docs.agenda.length > 0,
        isMinutesAvailable: docs.minutes.length > 0,
        agendaUniqueName: docs.agenda,
        minutesUniqueName: docs.minutes,
        latestDocumentType: docs.minutes.length > 0 ? 2 : 1,
      }),
    );
  }
  return Object.freeze({
    meetings: Object.freeze(meetings),
    searchLimitReached: SEARCH_LIMIT_REGEX.test(html),
  });
}
