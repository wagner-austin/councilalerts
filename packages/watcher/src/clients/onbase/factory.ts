import type { HttpClient } from "@councilalerts/shared";
import { isPdfBytes, tryParseJson, MeetingPlatform } from "@councilalerts/shared";

import type { OnBaseClient } from "./client.js";
import { buildOnBaseHeaders } from "./_shared.js";
import { decodeOnBaseAdvancedSearchResponse } from "./advanced.js";
import type { OnBaseAdvancedSearchHit, OnBaseAdvancedSearchParams } from "./advanced.js";
import { parseOnBaseItemDetailHtml } from "./agenda-item.js";
import type {
  OnBaseAgendaItemDetailFound,
  OnBaseAgendaItemDetailNotFound,
  OnBaseGetAgendaItemDetailParams,
} from "./agenda-item.js";
import type { OnBaseGetAgendaHtmlParams } from "./agenda-html.js";
import { ONBASE_AGENDA_PACKET_DOCUMENT_TYPE } from "./download.js";
import type { OnBaseAgendaPacket, OnBaseAgendaPacketParams } from "./download.js";
import type { OnBaseSearchParams } from "./search.js";
import { decodeOnBaseSearchPageMeetings } from "./search-page.js";
import type { OnBaseSearchPageMeeting } from "./search-page.js";
import { decodeOnBaseMeetingRows } from "./search-rows.js";
import type { OnBaseMeetingRowPage } from "./search-rows.js";

const AGENDA_PACKET_FILE_NAME = "AgendaPacket.pdf";

export function createRealOnBaseClient(
  baseUrl: string,
  city: string,
  userAgent: string,
  client: HttpClient,
): OnBaseClient {
  const headers = buildOnBaseHeaders(userAgent);

  return {
    platform: MeetingPlatform.Onbase,
    city,

    getAgendaPacket: async (
      params: OnBaseAgendaPacketParams,
    ): Promise<OnBaseAgendaPacket | null> => {
      const url = new URL(
        `/OnBaseAgendaOnline${params.instanceCode.toUpperCase()}/Documents/DownloadFileBytes/${AGENDA_PACKET_FILE_NAME}`,
        baseUrl,
      );
      url.searchParams.set("documentType", String(ONBASE_AGENDA_PACKET_DOCUMENT_TYPE));
      url.searchParams.set("meetingId", String(params.meetingId));
      const response = await client.get(url.toString(), { headers });
      if (response.status !== 200) {
        throw new Error(`OnBase DownloadFileBytes failed for ${AGENDA_PACKET_FILE_NAME} (${String(response.status)})`);
      }
      return isPdfBytes(response.bytes) ? Object.freeze({ url: url.toString(), bytes: response.bytes }) : null;
    },

    getSearchPageMeetings: async (
      instanceCode: string,
    ): Promise<readonly OnBaseSearchPageMeeting[]> => {

      const segment = instanceCode.toUpperCase();
      const url = new URL(
        `/OnBaseAgendaOnline${segment}/Meetings/Search`,
        baseUrl,
      );
      const response = await client.get(url.toString(), { headers });
      if (response.status !== 200) {
        throw new Error(
          `OnBase Search page failed for instanceCode=${instanceCode} (${String(response.status)}): ${response.body.slice(0, 200)}`,
        );
      }
      return decodeOnBaseSearchPageMeetings(response.body, instanceCode);
    },

    searchMeetingRows: async (
      instanceCode: string,
      params: OnBaseSearchParams,
    ): Promise<OnBaseMeetingRowPage> => {

      const segment = instanceCode.toUpperCase();
      const url = new URL(
        `/OnBaseAgendaOnline${segment}/Meetings/Search`,
        baseUrl,
      );
      url.searchParams.set("dropid", String(params.dropid));
      url.searchParams.set("mtids", params.mtids.join(","));
      url.searchParams.set("dropsv", params.dropsv);
      url.searchParams.set("dropev", params.dropev);
      if (params.keywords !== undefined && params.keywords !== "") {
        url.searchParams.set("keywords", params.keywords);
      }
      const response = await client.get(url.toString(), { headers });
      if (response.status !== 200) {
        throw new Error(
          `OnBase meeting-row Search failed for instanceCode=${instanceCode} (${String(response.status)}): ${response.body.slice(0, 200)}`,
        );
      }
      return decodeOnBaseMeetingRows(response.body);
    },

    getAgendaHtml: async (
      params: OnBaseGetAgendaHtmlParams,
    ): Promise<string> => {

      const segment = params.instanceCode.toUpperCase();
      const url = new URL(
        `/OnBaseAgendaOnline${segment}/Documents/ViewAgenda`,
        baseUrl,
      );
      url.searchParams.set("meetingId", String(params.meetingId));
      url.searchParams.set("type", "agenda");
      url.searchParams.set("doctype", String(params.doctype));

      const response = await client.get(url.toString(), {
        headers: {
          ...headers,
          accept: "*/*",
          "x-requested-with": "XMLHttpRequest",
        },
      });
      if (response.status !== 200) {
        throw new Error(
          `OnBase ViewAgenda failed for meetingId=${String(params.meetingId)} (${String(response.status)}): ${response.body.slice(0, 200)}`,
        );
      }
      return response.body;
    },

    getAgendaItemDetail: async (
      params: OnBaseGetAgendaItemDetailParams,
    ): Promise<OnBaseAgendaItemDetailFound | OnBaseAgendaItemDetailNotFound> => {
      const segment = params.instanceCode.toUpperCase();
      const url = new URL(
        `/OnBaseAgendaOnline${segment}/Meetings/ViewMeetingAgendaItem`,
        baseUrl,
      );
      url.searchParams.set("meetingId", String(params.meetingId));
      url.searchParams.set("itemId", String(params.itemId));
      url.searchParams.set(
        "isSection",
        params.isSection ? "true" : "false",
      );
      url.searchParams.set(
        "type",
        params.doctype === 2 ? "minutes" : "agenda",
      );

      const response = await client.get(url.toString(), {
        headers: {
          ...headers,
          accept: "*/*",
          "x-requested-with": "XMLHttpRequest",
        },
      });
      if (response.status !== 200) {
        throw new Error(
          `OnBase ViewMeetingAgendaItem failed for meetingId=${String(params.meetingId)} itemId=${String(params.itemId)} (${String(response.status)}): ${response.body.slice(0, 200)}`,
        );
      }
      return parseOnBaseItemDetailHtml(
        response.body,
        baseUrl,
        params.instanceCode,
        params.itemId,
        params.doctype,
      );
    },

    advancedSearch: async (
      params: OnBaseAdvancedSearchParams,
    ): Promise<readonly OnBaseAdvancedSearchHit[]> => {
      const url = new URL(
        "/OnBase/api/DocumentType/FullTextSearch",
        baseUrl,
      );
      const body = JSON.stringify({
        SearchText: params.searchText,
        FromDate: params.fromDate,
        ToDate: params.toDate,
        DocTypeID: params.docTypeId,
        Keywords: params.keywords.map((k) => ({
          ID: k.id,
          Value: k.value,
          KeywordOperator: k.operator,
        })),
        QueryLimit: params.queryLimit,
      });
      const response = await client.post(url.toString(), {
        headers: {
          ...headers,
          accept: "application/json",
          "content-type": "application/json",
        },
        body,
      });

      const span = `${params.fromDate}..${params.toDate}`;
      if (response.status !== 200) {
        throw new Error(
          `OnBase Advanced FullTextSearch failed (${String(response.status)}) for ${span}: ${response.body.slice(0, 200)}`,
        );
      }
      const parsed = tryParseJson(response.body, `${span} FullTextSearch response`);
      if (!parsed.ok) {
        throw new Error(parsed.error);
      }
      return decodeOnBaseAdvancedSearchResponse(parsed.value);
    },
  };
}
