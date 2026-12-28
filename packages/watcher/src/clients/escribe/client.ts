import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import type { ExtractClient, ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { isPdfBytes, MeetingPlatform } from "@councilalerts/shared";
import { NO_PRINTED_AGENDA } from "../../parsers/agenda-pdf/printed-notice.js";
import {
  buildEScribeCalendarBody,
  buildEScribeCalendarUrl,
} from "@councilalerts/civic-sources";
import { readPrintedAgendaBytes } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";
import { readWafFile } from "../waf-file.js";

import { decodeEScribeCalendar } from "./decode.js";
import type { EScribeMeeting } from "./decode.js";
import { listEScribeDocuments, walkEScribeAgendaItems } from "./items.js";
import { resolveSiteUrl } from "../site-url.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";

const CALENDAR_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-type": "application/json; charset=utf-8",
});

const CHALLENGE_TITLE = "<title>Verifying your browser";

const CHALLENGE_HEAD_BYTES = 4096;

function challengeRefusal(bytes: Uint8Array): string | null {
  const head = new TextDecoder("utf-8").decode(bytes.subarray(0, CHALLENGE_HEAD_BYTES));
  return head.includes(CHALLENGE_TITLE) ? `eScribe's "Verifying your browser" page` : null;
}

export interface EScribeAgendaPage {

  readonly items: readonly ParsedAgendaItem[];

  readonly documents: readonly ParsedAttachment[];
}

export interface EScribeClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.Escribe;

  fetchMeetings(meetingTypes: readonly string[]): Promise<readonly EScribeMeeting[]>;

  fetchAgendaPage(href: string): Promise<EScribeAgendaPage>;

  fetchAgendaPdf(href: string): Promise<PrintedAgenda>;

  resolveUrl(href: string): string;
}

function byStartThenId(a: EScribeMeeting, b: EScribeMeeting): number {
  if (a.startDate !== b.startDate) {
    return a.startDate < b.startDate ? -1 : 1;
  }
  return a.id < b.id ? -1 : 1;
}

export function createRealEScribeClient(
  base: string,
  city: string,
  http: HttpClient,
  files: Pick<ExtractClient, "fetchWafFile">,
  sleep: (ms: number) => Promise<void>,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): EScribeClient {
  const fetchMeetings = async (meetingTypes: readonly string[]): Promise<readonly EScribeMeeting[]> => {
    const url = buildEScribeCalendarUrl(base);
    const response = await http.post(url, { headers: CALENDAR_HEADERS, body: buildEScribeCalendarBody() });
    const parsed: unknown = JSON.parse(requireOk(response, "eScribe GetCalendarMeetings fetch failed", url).body);
    const wanted = new Set(meetingTypes);
    return Object.freeze(
      decodeEScribeCalendar(parsed)
        .filter((meeting) => wanted.has(meeting.meetingType))
        .sort(byStartThenId),
    );
  };

  const fetchAgendaPage = async (href: string): Promise<EScribeAgendaPage> => {
    const url = resolveSiteUrl(base, href);
    const html = requireOk(await http.get(url), "eScribe Meeting.aspx fetch failed", url).body;
    return Object.freeze({
      items: walkEScribeAgendaItems(html, base, classifyFile),
      documents: listEScribeDocuments(html, base, classifyFile),
    });
  };

  const fetchAgendaPdf = async (href: string): Promise<PrintedAgenda> => {
    const url = resolveSiteUrl(base, href);
    const fetched = await readWafFile(files, url, sleep, challengeRefusal);
    return isPdfBytes(fetched) ? readPrintedAgendaBytes(fetched, url) : NO_PRINTED_AGENDA;
  };

  return {
    platform: MeetingPlatform.Escribe,
    city,
    fetchMeetings,
    fetchAgendaPage,
    fetchAgendaPdf,
    resolveUrl: (href: string): string => resolveSiteUrl(base, href),
  };
}
