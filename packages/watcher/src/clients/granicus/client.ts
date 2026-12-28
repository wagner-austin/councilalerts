import {
  buildClipOnlyAgendaViewerUrl,
  buildClipPlayerUrl,
  buildGeneratedAgendaViewerUrl,
  buildGranicusHost,
  buildViewPublisherUrl,
} from "@councilalerts/civic-sources";
import {
  EVENT_ID_PATTERN,
  GRANICUS_PLACEHOLDER_EVENT_ID,
  NO_UNPLACED_TITLES,
} from "./constants.js";
import { extractRegexGroup } from "./pure-helpers.js";
import { extractMeetingsFromHtml } from "./meeting-list-walker.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import { fetchMinutesSplit } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";
import type { MeetingListEntry } from "./meeting-list-walker.js";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { MeetingPlatform, type HttpClient } from "@councilalerts/shared";

import { resolveAgendaFile, sittingAgendaOf } from "./agenda-file.js";
import { readAgendaPage, type AgendaPage } from "./agenda-walker.js";
import { NO_AGENDA } from "./empty-agenda.js";
import { resolveOnBaseHostedAgenda } from "./onbase-hosted.js";
import { resolveQuestysHostedAgenda } from "./questys-hosted.js";
import type { ResolvedAgenda } from "./resolved-agenda.js";

const _EMPTY_AGENDA_ITEMS: readonly ParsedAgendaItem[] = Object.freeze([]);

import type { GranicusClient } from "./client-types.js";
export type { GranicusClient } from "./client-types.js";

export function createRealGranicusClient(
  baseUrl: string,
  city: string,
  granicusSubdomain: string,
  viewId: number,
  client: HttpClient,
  meetingType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): GranicusClient {

  const fetchMeetings = async (): Promise<readonly MeetingListEntry[]> => {
    const url = buildViewPublisherUrl(baseUrl, viewId);
    const response = requireOk(await client.get(url), "Granicus ViewPublisher fetch failed", url);
    return extractMeetingsFromHtml(
      response.body,
      viewId,
      baseUrl,
      granicusSubdomain,
      meetingType,
    );
  };

  const fetchAgendaPage = async (eventId: string): Promise<AgendaPage> => {
    const url = buildGeneratedAgendaViewerUrl(baseUrl, eventId, viewId);
    const response = requireOk(await client.get(url), "Granicus GeneratedAgendaViewer fetch failed", url);
    return readAgendaPage(response.body, baseUrl);
  };

  const fetchAgendaItems = async (
    eventId: string,
  ): Promise<readonly ParsedAgendaItem[]> => (await fetchAgendaPage(eventId)).items;

  const readHostFile = async (fileUrl: string): Promise<ResolvedAgenda> => {
    const linked = new URL(fileUrl);
    const url = `${baseUrl}${linked.pathname}${linked.search}`;
    const response = requireOk(await client.get(url), "Granicus linked agenda fetch failed", url);
    return resolveAgendaFile(response.bytes, fileUrl, buildGranicusHost(granicusSubdomain));
  };

  const fetchClipOnlyAgenda = async (
    agendaUrl: string,
  ): Promise<ResolvedAgenda> => {
    const response = await client.get(agendaUrl);
    if (response.status < 200 || response.status >= 300) {
      return Object.freeze({
        items: _EMPTY_AGENDA_ITEMS,
        extractableAgendaUrl: null,
        documents: null,
        unplacedTitles: NO_UNPLACED_TITLES,
        notice: null,
        sitting: null,
        presentation: false,
      });
    }
    const contentType = response.headers["content-type"];
    if (contentType === undefined || contentType === "") {

      return Object.freeze({
        items: _EMPTY_AGENDA_ITEMS,
        extractableAgendaUrl: null,
        documents: null,
        unplacedTitles: NO_UNPLACED_TITLES,
        notice: null,
        sitting: null,
        presentation: false,
      });
    }
    if (!contentType.toLowerCase().includes("text/html")) {

      return resolveAgendaFile(response.bytes, agendaUrl, buildGranicusHost(granicusSubdomain));
    }

    const host = buildGranicusHost(granicusSubdomain);
    const page = readAgendaPage(response.body, host);

    const sittingAgenda = sittingAgendaOf(page.items, host);
    const printed = sittingAgenda === null ? null : await readHostFile(sittingAgenda.url);
    const itemized = sittingAgenda !== null && printed !== null && printed.items.length > 0;
    return Object.freeze({
      items: itemized ? printed.items : page.items,
      extractableAgendaUrl: itemized ? sittingAgenda.url : agendaUrl,
      documents: !itemized
        ? page.documents
        : printed.documents === null
          ? null
          : [...page.documents.filter((document) => document.url !== sittingAgenda.url), ...printed.documents],
      unplacedTitles: NO_UNPLACED_TITLES,
      notice: printed === null ? null : printed.notice,
      sitting: page.sitting ?? printed?.sitting ?? null,
      presentation: false,
    });
  };

  const resolveAgendaItems = async (
    eventId: string | null,
    agendaUrl: string | null,
  ): Promise<ResolvedAgenda> => {
    if (eventId !== null) {
      const page = await fetchAgendaPage(eventId);

      return Object.freeze({
        items: page.items,
        extractableAgendaUrl: agendaUrl,
        documents: page.documents,
        unplacedTitles: NO_UNPLACED_TITLES,
        notice: null,
        sitting: page.sitting,
        presentation: false,
      });
    }
    if (agendaUrl !== null) {
      return fetchClipOnlyAgenda(agendaUrl);
    }

    return NO_AGENDA;
  };

  const resolveEventIdFromClip = async (clipId: string): Promise<string> => {
    const url = buildClipOnlyAgendaViewerUrl(baseUrl, clipId, viewId);
    const response = await client.get(url);
    const resolved = extractRegexGroup(EVENT_ID_PATTERN, response.body);
    if (resolved === null || resolved === GRANICUS_PLACEHOLDER_EVENT_ID) {

      return "";
    }
    return resolved;
  };

  const agendaLanding = async (agendaUrl: string): Promise<string> => {
    const response = await client.stream(agendaUrl);
    if (response.body !== null) await response.body.cancel();
    return response.status < 200 || response.status >= 300 ? "" : response.url;
  };

  const videoUrl = (clipId: string | null): string | null => {
    return buildClipPlayerUrl(clipId, viewId, granicusSubdomain);
  };

  return {
    platform: MeetingPlatform.Granicus,
    city,
    granicusSubdomain,
    viewId,
    fetchMeetings,
    fetchAgendaItems,
    fetchClipOnlyAgenda,
    resolveAgendaItems,
    resolveQuestysHostedAgenda: (agendaUrl: string | null) =>
      resolveQuestysHostedAgenda(client, buildGranicusHost(granicusSubdomain), agendaUrl),
    resolveOnBaseHostedAgenda: (agendaUrl: string | null) =>
      resolveOnBaseHostedAgenda(client, city, agendaUrl),
    splitMinutesReport: (url: string, dates: readonly string[]) => fetchMinutesSplit(client, url, dates),
    resolveEventIdFromClip,
    agendaLanding,
    videoUrl,
  };
}
