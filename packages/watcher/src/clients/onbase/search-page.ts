import {
  isRecord,
  requireBoolean,
  requireNumber,
  requireRecord,
  requireString,
} from "@councilalerts/shared";

import type { OnBaseDocumentType } from "./download.js";

export interface OnBaseSearchPageMeeting {

  readonly id: number;

  readonly name: string;

  readonly meetingTypeName: string;

  readonly time: string;

  readonly isAgendaAvailable: boolean;

  readonly isMinutesAvailable: boolean;

  readonly agendaUniqueName: string;

  readonly minutesUniqueName: string;

  readonly latestDocumentType: OnBaseDocumentType;
}

export function extractSearchPageJson(html: string): string {
  const marker = "showSearchResults(new SearchResults(";
  const start = html.indexOf(marker);
  if (start === -1) {
    throw new Error(
      "OnBase Search page: inline 'showSearchResults(new SearchResults(' marker not found — server contract drift",
    );
  }
  const jsonStart = start + marker.length;
  if (html.charAt(jsonStart) !== "{") {
    throw new Error(
      `OnBase Search page: expected '{' after marker, got '${html.charAt(jsonStart)}'`,
    );
  }
  let depth = 0;
  for (let i = jsonStart; i < html.length; i++) {
    const ch = html.charAt(i);
    if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return html.substring(jsonStart, i + 1);
      }
    }
  }
  throw new Error(
    "OnBase Search page: brace-matcher hit end of body before depth returned to zero",
  );
}

export function decodeSearchPageMeeting(
  raw: Readonly<Record<string, unknown>>,
  field: string,
): OnBaseSearchPageMeeting {
  const latestRaw = requireNumber(
    raw["LatestDocumentType"],
    `${field}.LatestDocumentType`,
  );
  if (latestRaw !== 1 && latestRaw !== 2) {
    throw new Error(
      `${field}.LatestDocumentType must be 1 or 2, got ${String(latestRaw)}`,
    );
  }
  return {
    id: requireNumber(raw["ID"], `${field}.ID`),
    name: requireString(raw["Name"], `${field}.Name`),
    meetingTypeName: requireString(
      raw["MeetingTypeName"],
      `${field}.MeetingTypeName`,
    ),
    time: requireString(raw["Time"], `${field}.Time`),
    isAgendaAvailable: requireBoolean(
      raw["IsAgendaAvailable"],
      `${field}.IsAgendaAvailable`,
    ),
    isMinutesAvailable: requireBoolean(
      raw["IsMinutesAvailable"],
      `${field}.IsMinutesAvailable`,
    ),
    agendaUniqueName: requireString(
      raw["AgendaUniqueName"],
      `${field}.AgendaUniqueName`,
    ),
    minutesUniqueName: requireString(
      raw["MinutesUniqueName"],
      `${field}.MinutesUniqueName`,
    ),
    latestDocumentType: latestRaw,
  };
}

export function decodeOnBaseSearchPageMeetings(
  html: string,
  instanceCode: string,
): readonly OnBaseSearchPageMeeting[] {
  const json = extractSearchPageJson(html);
  const parsedUnknown: unknown = JSON.parse(json);

  const parsed = requireRecord(
    parsedUnknown,
    `OnBase Search page (instanceCode=${instanceCode}) top-level`,
  );
  const meetingsRaw = parsed["Meetings"];
  if (!Array.isArray(meetingsRaw)) {
    throw new Error(
      `OnBase Search page (instanceCode=${instanceCode}): "Meetings" is not an array`,
    );
  }
  const meetings: OnBaseSearchPageMeeting[] = [];
  for (let i = 0; i < meetingsRaw.length; i++) {
    const entry = meetingsRaw[i];
    if (!isRecord(entry)) {
      throw new Error(
        `OnBase Search page (instanceCode=${instanceCode}): Meetings[${String(i)}] is not an object`,
      );
    }
    meetings.push(decodeSearchPageMeeting(entry, `Meetings[${String(i)}]`));
  }
  return Object.freeze(meetings);
}
