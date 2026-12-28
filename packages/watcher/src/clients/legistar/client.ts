import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import { MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import type {
  LegistarEvent,
  LegistarEventDocuments,
  LegistarEventItem,
  LegistarInSitePage,
  LegistarMatter,
  LegistarMatterAttachment,
  LegistarMatterVersion,
} from "./types.js";
import { fetchPrintedAgenda } from "../printed-agenda.js";
import { extractInSiteAgendaPdfUrl, extractInSiteMinutesPdfUrl } from "./attachments.js";
import {
  decodeLegistarArray,
  decodeLegistarEvent,
  decodeLegistarEventItem,
  decodeLegistarMatter,
  decodeLegistarMatterAttachment,
  decodeLegistarMatterText,
  decodeLegistarMatterVersion,
} from "./decode.js";
import { eventHasPublishedAgenda } from "./published-agenda.js";
import { readInSiteMeetingPage } from "./insite-page.js";
import { matterTextHoldsMoreThanTitle } from "./matter-text.js";
import {
  LEGISTAR_PAGE_SIZE,
  buildEventItemsUrl,
  buildEventsUrl,
  buildMatterAttachmentsUrl,
  buildMatterTextUrl,
  buildMatterVersionsUrl,
  buildMattersOfBodiesUrl,
} from "./api-urls.js";

const MATTER_REPORT_NAME = "Staff Report";

export interface LegistarClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.Legistar;

  readonly city: string;

  getEvents(bodyIds: readonly number[]): Promise<readonly LegistarEvent[]>;
  getEventItems(eventId: number): Promise<readonly LegistarEventItem[]>;

  getMattersOfBodies(
    bodyIds: readonly number[],
    sinceDate?: string,
  ): Promise<readonly LegistarMatter[]>;
  getMatterAttachments(
    matterId: number,
  ): Promise<readonly LegistarMatterAttachment[]>;

  getMatterReport(matterId: number): Promise<LegistarMatterAttachment | null>;

  resolveEventDocuments(event: LegistarEvent): Promise<LegistarEventDocuments>;

  readAgenda(agendaUrl: string): Promise<PrintedAgenda>;
}

function buildJsonHeaders(userAgent: string): Readonly<Record<string, string>> {
  return Object.freeze({
    accept: "application/json",
    "accept-language": "en-US",
    "user-agent": userAgent,
  });
}

async function fetchJson(
  client: HttpClient,
  url: string,
  headers: Readonly<Record<string, string>>,
  endpointLabel: string,
): Promise<string> {
  const response = await client.get(url, { headers });
  return requireOkBody(response.status, response.body, url, endpointLabel);
}

async function fetchAllPages<T>(
  client: HttpClient,
  urlForSkip: (skip: number) => string,
  headers: Readonly<Record<string, string>>,
  endpointLabel: string,
  decodePage: (body: string) => readonly T[],
): Promise<readonly T[]> {
  const rows: T[] = [];
  for (let skip = 0; ; skip += LEGISTAR_PAGE_SIZE) {
    const page = decodePage(await fetchJson(client, urlForSkip(skip), headers, endpointLabel));
    rows.push(...page);
    if (page.length < LEGISTAR_PAGE_SIZE) return Object.freeze(rows);
  }
}

function requireOkBody(
  status: number,
  body: string,
  url: string,
  endpointLabel: string,
): string {
  if (status !== 200) {
    throw new Error(
      `legistar ${endpointLabel} fetch failed: HTTP ${String(status)} for ${url.slice(0, 200)} — body: ${body.slice(0, 200)}`,
    );
  }
  return body;
}

const INSITE_PAGE_REMOVED_STATUS = 410;

const REMOVED_INSITE_PAGE: LegistarInSitePage = Object.freeze({
  meetingFiles: Object.freeze([]),
  itemFileNumbers: Object.freeze([]),
});

export function createRealLegistarClient(
  legistarClient: string,
  userAgent: string,
  httpClient: HttpClient,
): LegistarClient {
  const headers = buildJsonHeaders(userAgent);
  const htmlHeaders: Readonly<Record<string, string>> = Object.freeze({
    accept: "text/html",
    "accept-language": "en-US",
    "user-agent": userAgent,
  });
  return {
    platform: MeetingPlatform.Legistar,
    city: legistarClient,

    getEvents: async (bodyIds: readonly number[]): Promise<readonly LegistarEvent[]> =>
      fetchAllPages(
        httpClient,
        (skip) => buildEventsUrl(legistarClient, bodyIds, skip),
        headers,
        "GET events",
        (body) => decodeLegistarArray(body, decodeLegistarEvent, "Event"),
      ),

    getEventItems: async (
      eventId: number,
    ): Promise<readonly LegistarEventItem[]> => {
      const url = buildEventItemsUrl(legistarClient, eventId);
      const body = await fetchJson(httpClient, url, headers, "GET eventitems");
      return decodeLegistarArray(body, decodeLegistarEventItem, "EventItem");
    },

    getMattersOfBodies: async (
      bodyIds: readonly number[],
      sinceDate?: string,
    ): Promise<readonly LegistarMatter[]> =>
      fetchAllPages(
        httpClient,
        (skip) => buildMattersOfBodiesUrl(legistarClient, bodyIds, skip, sinceDate),
        headers,
        "GET matters",
        (body) => decodeLegistarArray(body, decodeLegistarMatter, "Matter"),
      ),

    getMatterAttachments: async (
      matterId: number,
    ): Promise<readonly LegistarMatterAttachment[]> => {
      const url = buildMatterAttachmentsUrl(legistarClient, matterId);
      const body = await fetchJson(
        httpClient,
        url,
        headers,
        "GET matter-attachments",
      );
      return decodeLegistarArray(
        body,
        decodeLegistarMatterAttachment,
        "MatterAttachment",
      );
    },

    getMatterReport: async (
      matterId: number,
    ): Promise<LegistarMatterAttachment | null> => {
      const versions = decodeLegistarArray(
        await fetchJson(httpClient, buildMatterVersionsUrl(legistarClient, matterId), headers, "GET matter-versions"),
        decodeLegistarMatterVersion,
        "MatterVersion",
      );
      const latest = versions.reduce<LegistarMatterVersion | null>(
        (best, version) => (best === null || Number(version.value) > Number(best.value) ? version : best),
        null,
      );
      if (latest === null) return null;
      const url = buildMatterTextUrl(legistarClient, matterId, latest.key);
      const text = decodeLegistarMatterText(await fetchJson(httpClient, url, headers, "GET matter-text"));
      if (text.rtf === null || text.rtf.trim() === "") return null;
      if (text.plain !== null && !matterTextHoldsMoreThanTitle(text.plain)) return null;
      return Object.freeze({
        attachmentId: text.textId,
        name: MATTER_REPORT_NAME,
        hyperlink: url,
        isHyperlink: false,
      });
    },

    resolveEventDocuments: async (
      event: LegistarEvent,
    ): Promise<LegistarEventDocuments> => {
      const needsAgenda = event.agendaFile === null && eventHasPublishedAgenda(event);
      const needsMinutes = event.minutesFile === null;

      const response = await httpClient.get(event.inSiteUrl, {
        headers: htmlHeaders,
      });
      if (response.status === INSITE_PAGE_REMOVED_STATUS) {
        return Object.freeze({
          agendaFile: event.agendaFile,
          inSiteMinutesFile: null,
          page: REMOVED_INSITE_PAGE,
        });
      }
      const html = requireOkBody(
        response.status,
        response.body,
        event.inSiteUrl,
        "GET insite-meeting-detail",
      );
      return Object.freeze({
        agendaFile: needsAgenda
          ? extractInSiteAgendaPdfUrl(html, event.inSiteUrl)
          : event.agendaFile,
        inSiteMinutesFile: needsMinutes
          ? extractInSiteMinutesPdfUrl(html, event.inSiteUrl)
          : null,
        page: readInSiteMeetingPage(html, event.inSiteUrl),
      });
    },

    readAgenda: (agendaUrl: string): Promise<PrintedAgenda> => fetchPrintedAgenda(httpClient, agendaUrl),
  };
}
