import type { HttpClient, HttpResponse } from "@councilalerts/shared";
import { isPdfBytes, MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { readPrintedAgendaBytes } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";
import {
  buildAgendaItemDetailUrl,
  buildMeetingDetailUrl,
  buildMeetingListUrl,
  buildMeetingYearUrl,
} from "./urls.js";
import type { ProvoxAgendaItemPage } from "./agenda-item-page-parser.js";
import { parseAgendaItemPage } from "./agenda-item-page-parser.js";
import type { MeetingListEntry } from "./meeting-list-walker.js";
import { extractMeetingsFromHtml } from "./meeting-list-walker.js";
import type { MeetingDetailFields } from "./meeting-detail-parser.js";
import { parseMeetingDetail } from "./meeting-detail-parser.js";
import type { ProvoxClient } from "./types.js";

export function createRealProvoxClient(
  city: string,
  userAgent: string,
  client: HttpClient,
): ProvoxClient {
  const headers = Object.freeze({
    "user-agent": userAgent,
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US",
  });

  const get = async (url: string): Promise<HttpResponse> =>
    requireOk(await client.get(url, { headers }), "Provox fetch failed", url);

  return {
    platform: MeetingPlatform.ProvoxIcompass,
    city,

    fetchMeetingList: async (): Promise<readonly MeetingListEntry[]> =>
      extractMeetingsFromHtml((await get(buildMeetingListUrl(city))).body),

    fetchMeetingYear: async (year: number): Promise<readonly MeetingListEntry[]> =>
      extractMeetingsFromHtml((await get(buildMeetingYearUrl(city, year))).body),

    fetchMeetingDetail: async (meetingId: string): Promise<MeetingDetailFields> =>
      parseMeetingDetail((await get(buildMeetingDetailUrl(city, meetingId))).body),

    fetchAgendaItem: async (agendaItemId: string): Promise<ProvoxAgendaItemPage> =>
      parseAgendaItemPage((await get(buildAgendaItemDetailUrl(city, agendaItemId))).body),

    readAgendaFile: async (agendaUrl: string): Promise<PrintedAgenda> => {
      const { bytes } = await get(agendaUrl);
      if (!isPdfBytes(bytes)) {
        throw new Error(`PROVOX_AGENDA_FILE_NOT_PDF: ${agendaUrl} did not answer a PDF`);
      }

      return readPrintedAgendaBytes(bytes, agendaUrl);
    },
  };
}
