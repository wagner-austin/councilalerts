import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import { isPdfBytes, MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { fetchPrintedAgenda, fetchPrintedStartMinutes } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";
import { readContainedAgenda } from "./contained-agenda.js";

import {
  buildArchiveCenterFileUrl,
  buildArchiveCenterModuleUrl,
  parseArchiveCenterModule,
} from "./archive-center.js";
import type { ArchiveCenterDocument } from "./archive-center.js";
import { parseAgendaCenterRows, parseAgendaCenterYears } from "./listing.js";
import type { AgendaCenterRow } from "./listing.js";
import { parseAgendaCenterOutline, readAgendaCenterPublication } from "./outline.js";
import type { AgendaCenterPublication } from "./outline.js";
import {
  AgendaCenterFileKind,
  buildAgendaCenterFileUrl,
  buildAgendaCenterOutlineUrl,
  buildAgendaCenterPageUrl,
  buildAgendaCenterYearListForm,
  buildAgendaCenterYearListUrl,
} from "./urls.js";

const YEAR_LIST_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
  "x-requested-with": "XMLHttpRequest",
});

export interface CivicPlusAgendaCenterClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.Civicplus;

  fetchMeetings(categoryId: number): Promise<readonly AgendaCenterRow[]>;

  readAgenda(agendaUrl: string): Promise<PrintedAgenda>;

  readPublication(agendaFileKey: string): Promise<AgendaCenterPublication>;

  readStartMinutes(agendaUrl: string): Promise<number | null>;

  fileUrl(kind: AgendaCenterFileKind, fileKey: string): string;

  fetchArchiveModule(moduleId: number): Promise<readonly ArchiveCenterDocument[]>;

  archiveFileUrl(documentId: number): string;
}

function byDateThenId(a: AgendaCenterRow, b: AgendaCenterRow): number {
  if (a.date !== b.date) {
    return a.date < b.date ? -1 : 1;
  }
  return a.agendaId - b.agendaId;
}

export function createRealCivicPlusAgendaCenterClient(
  base: string,
  city: string,
  http: HttpClient,
): CivicPlusAgendaCenterClient {
  const fetchMeetings = async (categoryId: number): Promise<readonly AgendaCenterRow[]> => {
    const pageUrl = buildAgendaCenterPageUrl(base);
    const page = await http.get(pageUrl);
    const years = parseAgendaCenterYears(requireOk(page, "AgendaCenter page fetch failed", pageUrl).body, categoryId);
    const rows: AgendaCenterRow[] = [];
    const listUrl = buildAgendaCenterYearListUrl(base);
    for (const year of years) {
      const response = await http.post(listUrl, {
        headers: YEAR_LIST_HEADERS,
        body: buildAgendaCenterYearListForm(year, categoryId),
      });
      rows.push(...parseAgendaCenterRows(requireOk(response, "AgendaCenter UpdateCategoryList fetch failed", listUrl).body));
    }
    return Object.freeze(rows.sort(byDateThenId));
  };

  const fetchArchiveModule = async (moduleId: number): Promise<readonly ArchiveCenterDocument[]> => {
    const moduleUrl = buildArchiveCenterModuleUrl(base, moduleId);
    const response = await http.get(moduleUrl);
    return parseArchiveCenterModule(requireOk(response, "AgendaCenter archive module fetch failed", moduleUrl).body);
  };

  const readPublication = async (agendaFileKey: string): Promise<AgendaCenterPublication> => {
    const outlineUrl = buildAgendaCenterOutlineUrl(base, agendaFileKey);
    const response = requireOk(await http.get(outlineUrl), "AgendaCenter outline fetch failed", outlineUrl);
    return readAgendaCenterPublication(
      buildAgendaCenterFileUrl(base, AgendaCenterFileKind.Agenda, agendaFileKey),
      isPdfBytes(response.bytes) ? null : parseAgendaCenterOutline(response.body, outlineUrl),
    );
  };

  return {
    platform: MeetingPlatform.Civicplus,
    city,
    fetchMeetings,
    readPublication,
    fileUrl: (kind: AgendaCenterFileKind, fileKey: string): string => buildAgendaCenterFileUrl(base, kind, fileKey),
    readAgenda: async (agendaUrl: string): Promise<PrintedAgenda> => readContainedAgenda(http, await fetchPrintedAgenda(http, agendaUrl)),
    readStartMinutes: (agendaUrl: string): Promise<number | null> => fetchPrintedStartMinutes(http, agendaUrl),
    fetchArchiveModule,
    archiveFileUrl: (documentId: number): string => buildArchiveCenterFileUrl(base, documentId),
  };
}
