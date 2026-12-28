import { BROWSER_HEADERS, isPdfBytes, openPdf, MeetingPlatform } from "@councilalerts/shared";
import type { HttpClient, HttpResponse, MeetingPlatformClient } from "@councilalerts/shared";
import { buildPageLines } from "../../parsers/agenda-pdf/lines.js";
import { NO_PRINTED_AGENDA } from "../../parsers/agenda-pdf/printed-notice.js";
import { printedSessionHeading } from "../../parsers/agenda-pdf/printed-heading.js";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { readPrintedAgendaBytes } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import { parseGovAccessYearTable } from "./year-table.js";
import type { GovAccessYearTable } from "./year-table.js";

export interface GovAccessAgendaReading {

  readonly printed: PrintedAgenda;

  readonly heading: string | null;
}

export interface GovAccessArchiveClient extends MeetingPlatformClient {

  fetchYearPage(path: string): Promise<GovAccessYearTable>;

  readAgenda(agendaUrl: string): Promise<GovAccessAgendaReading>;
}

async function getOrThrow(http: HttpClient, url: string): Promise<HttpResponse> {
  return requireOk(await http.get(url, { headers: BROWSER_HEADERS }), "GOVACCESS_FETCH_FAILED", url);
}

async function readAgendaBytes(bytes: Uint8Array, agendaUrl: string): Promise<GovAccessAgendaReading> {
  if (!isPdfBytes(bytes)) {
    return { printed: NO_PRINTED_AGENDA, heading: null };
  }
  const printed = await readPrintedAgendaBytes(bytes, agendaUrl);
  const pdf = await openPdf(bytes);
  try {
    return { printed, heading: printedSessionHeading(buildPageLines(await pdf.readPage(1))) };
  } finally {
    await pdf.close();
  }
}

export function createRealGovAccessArchiveClient(baseUrl: string, city: string, http: HttpClient): GovAccessArchiveClient {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    platform: MeetingPlatform.Granicus,
    city,
    fetchYearPage: async (path: string): Promise<GovAccessYearTable> => {
      const url = `${base}${path}`;
      return parseGovAccessYearTable((await getOrThrow(http, url)).body, url);
    },
    readAgenda: async (agendaUrl: string): Promise<GovAccessAgendaReading> =>
      readAgendaBytes((await getOrThrow(http, agendaUrl)).bytes, agendaUrl),
  };
}
