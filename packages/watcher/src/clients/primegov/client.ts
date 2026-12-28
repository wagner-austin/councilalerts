import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import { MeetingPlatform } from "@councilalerts/shared";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { fetchPrintedAgenda, fetchPrintedAgendaWithPacket } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import { decodePrimeGovArchivedYears, decodePrimeGovMeetings } from "./decode.js";
import type { PrimeGovMeeting } from "./decode.js";
import { readPrimeGovAgendaPage, untitledPrimeGovPageItemIds } from "./items.js";
import { readPrimeGovPortalError } from "./portal-error.js";
import type { PrimeGovAgendaPageServed, PrimeGovPortalErrorServed } from "./portal-error.js";
import {
  decodePrimeGovItemTitle,
  decodePrimeGovSearchRows,
  PrimeGovSearchRowKind,
  projectPrimeGovSearchItems,
  unlistedPrimeGovSearchItems,
} from "./search.js";
import type { PrimeGovSearchItems, PrimeGovSearchRow } from "./search.js";
import {
  buildPrimeGovArchivedMeetingsUrl,
  buildPrimeGovArchivedYearsUrl,
  buildPrimeGovDocumentUrl,
  buildPrimeGovItemUrl,
  buildPrimeGovMeetingPageUrl,
  buildPrimeGovSearchForm,
  buildPrimeGovSearchUrl,
  buildPrimeGovUpcomingMeetingsUrl,
} from "@councilalerts/civic-sources";

const FORM_CONTENT_TYPE = "application/x-www-form-urlencoded; charset=UTF-8";

export interface PrimeGovSearchKey {

  readonly committeeId: number;

  readonly date: string;
}

export interface PrimeGovFetchMeetingsOptions {

  readonly minArchiveYear?: number;
}

export interface PrimeGovClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.PrimeGov;

  fetchMeetings(
    committeeId: number,
    options?: PrimeGovFetchMeetingsOptions,
  ): Promise<readonly PrimeGovMeeting[]>;

  fetchAgendaPage(
    templateId: number,
    otherBodyNames: readonly string[],
    search: PrimeGovSearchKey,
  ): Promise<PrimeGovAgendaPageServed | PrimeGovPortalErrorServed>;

  fetchSearchItems(committeeId: number, meetingId: number, date: string): Promise<PrimeGovSearchItems>;

  fetchAgendaPdf(templateId: number, packetTemplateId: number | null): Promise<PrintedAgenda>;

  meetingPageUrl(templateId: number): string;

  documentUrl(templateId: number): string;
}

async function getText(http: HttpClient, url: string, label: string): Promise<string> {
  return requireOk(await http.get(url), `PrimeGov ${label} fetch failed`, url).body;
}

async function getJson(http: HttpClient, url: string, label: string): Promise<unknown> {
  const parsed: unknown = JSON.parse(await getText(http, url, label));
  return parsed;
}

async function postFormJson(http: HttpClient, url: string, form: string, label: string): Promise<unknown> {
  const response = await http.post(url, {
    headers: { "content-type": FORM_CONTENT_TYPE },
    body: form,
  });
  const parsed: unknown = JSON.parse(requireOk(response, `PrimeGov ${label} fetch failed`, url).body);
  return parsed;
}

function byStartThenId(a: PrimeGovMeeting, b: PrimeGovMeeting): number {
  if (a.dateTime !== b.dateTime) {
    return a.dateTime < b.dateTime ? -1 : 1;
  }
  return a.id - b.id;
}

export function createRealPrimeGovClient(
  base: string,
  city: string,
  http: HttpClient,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): PrimeGovClient {
  const fetchMeetings = async (
    committeeId: number,
    options?: PrimeGovFetchMeetingsOptions,
  ): Promise<readonly PrimeGovMeeting[]> => {
    const years = decodePrimeGovArchivedYears(
      await getJson(http, buildPrimeGovArchivedYearsUrl(base), "GetArchivedMeetingYears"),
    );
    const minArchiveYear = options?.minArchiveYear;
    const byId = new Map<number, PrimeGovMeeting>();
    for (const year of years) {
      if (minArchiveYear !== undefined && year < minArchiveYear) {
        continue;
      }
      const url = buildPrimeGovArchivedMeetingsUrl(base, year, committeeId);
      const label = "ListArchivedMeetingsByCommitteeId";
      for (const meeting of decodePrimeGovMeetings(await getJson(http, url, label), label)) {
        byId.set(meeting.id, meeting);
      }
    }
    const upcomingLabel = "ListUpcomingMeetings";
    const upcoming = decodePrimeGovMeetings(
      await getJson(http, buildPrimeGovUpcomingMeetingsUrl(base), upcomingLabel),
      upcomingLabel,
    );
    for (const meeting of upcoming) {
      if (meeting.committeeId === committeeId && !byId.has(meeting.id)) {
        byId.set(meeting.id, meeting);
      }
    }
    return Object.freeze([...byId.values()].sort(byStartThenId));
  };

  const searchRows = async (search: PrimeGovSearchKey): Promise<readonly PrimeGovSearchRow[]> =>
    decodePrimeGovSearchRows(
      await postFormJson(http, buildPrimeGovSearchUrl(base), buildPrimeGovSearchForm(search.committeeId, search.date), "PublicPortal/search"),
    );

  const fetchAgendaPage = async (
    templateId: number,
    otherBodyNames: readonly string[],
    search: PrimeGovSearchKey,
  ): Promise<PrimeGovAgendaPageServed | PrimeGovPortalErrorServed> => {
    const html = await getText(http, buildPrimeGovMeetingPageUrl(base, templateId), "Portal/Meeting");
    const message = readPrimeGovPortalError(html);
    if (message !== null) {
      return { kind: "portal_error", message };
    }
    const untitled = new Set(untitledPrimeGovPageItemIds(html));
    const searchedTitles = new Map<number, string>();
    if (untitled.size > 0) {
      for (const row of await searchRows(search)) {
        if (row.kind === PrimeGovSearchRowKind.Item && untitled.has(row.id)) {
          searchedTitles.set(row.id, row.title);
        }
      }
    }
    return { kind: "page", page: readPrimeGovAgendaPage(html, base, otherBodyNames, searchedTitles, classifyFile) };
  };

  const fetchSearchItems = async (
    committeeId: number,
    meetingId: number,
    date: string,
  ): Promise<PrimeGovSearchItems> => {
    const rows = await searchRows({ committeeId, date });
    const unlistedTitles = new Map<number, string>();
    for (const { ownerItemId, itemUuid } of unlistedPrimeGovSearchItems(rows, meetingId)) {
      if (itemUuid !== null) {
        unlistedTitles.set(
          ownerItemId,
          decodePrimeGovItemTitle(await getJson(http, buildPrimeGovItemUrl(base, itemUuid), "GetForPortalV1")),
        );
      }
    }
    return projectPrimeGovSearchItems(rows, meetingId, unlistedTitles, base, classifyFile);
  };

  return {
    platform: MeetingPlatform.PrimeGov,
    city,
    fetchMeetings,
    fetchAgendaPage,
    fetchSearchItems,
    fetchAgendaPdf: (templateId: number, packetTemplateId: number | null): Promise<PrintedAgenda> =>
      packetTemplateId === null
        ? fetchPrintedAgenda(http, buildPrimeGovDocumentUrl(base, templateId))
        : fetchPrintedAgendaWithPacket(http, buildPrimeGovDocumentUrl(base, templateId), buildPrimeGovDocumentUrl(base, packetTemplateId)),
    meetingPageUrl: (templateId: number): string => buildPrimeGovMeetingPageUrl(base, templateId),
    documentUrl: (templateId: number): string => buildPrimeGovDocumentUrl(base, templateId),
  };
}
