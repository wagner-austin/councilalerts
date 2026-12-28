import { BROWSER_HEADERS, type HttpClient } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import type { OpenCitiesAgendaHost } from "@councilalerts/civic-sources";
import { readPrintedAgendaFile } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import { openCitiesMeetingPageUrl, readOpenCitiesMeetingPage } from "./meeting-page.js";
import type { OpenCitiesMeetingPage } from "./meeting-page.js";

const NOT_FOUND = 404;

export interface OpenCitiesClient {

  fetchMeetingPage(date: string): Promise<OpenCitiesMeetingPage | null>;

  readAgenda(agendaUrl: string): Promise<PrintedAgenda>;
}

const FETCH_FAILED = "OPENCITIES_FETCH_FAILED";

export function createRealOpenCitiesClient(host: OpenCitiesAgendaHost, http: HttpClient): OpenCitiesClient {
  return {
    fetchMeetingPage: async (date: string): Promise<OpenCitiesMeetingPage | null> => {
      const url = openCitiesMeetingPageUrl(host, date);
      const response = await http.get(url, { headers: BROWSER_HEADERS });
      if (response.status === NOT_FOUND) {
        return null;
      }
      const page = readOpenCitiesMeetingPage(requireOk(response, FETCH_FAILED, url).body, url);
      if (page.date !== date) {
        throw new Error(`OPENCITIES_PAGE_DATE_MISMATCH: ${url} prints the meeting of ${page.date}, not ${date}`);
      }
      return page;
    },
    readAgenda: async (agendaUrl: string): Promise<PrintedAgenda> =>
      readPrintedAgendaFile(requireOk(await http.get(agendaUrl, { headers: BROWSER_HEADERS }), FETCH_FAILED, agendaUrl).bytes, agendaUrl),
  };
}
