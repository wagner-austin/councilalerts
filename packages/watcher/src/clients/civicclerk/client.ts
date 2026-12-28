import type { HttpClient, HttpResponse, OpenPdf, MeetingPlatformClient } from "@councilalerts/shared";
import { isPdfBytes, MeetingPlatform, openPdf } from "@councilalerts/shared";
import { itemizeAgendaPdf } from "../../parsers/agenda-pdf/agenda.js";
import {
  itemizePrintedAgenda,
  printedAgendaPages,
} from "../../parsers/agenda-pdf/printed-links.js";
import { NO_PRINTED_AGENDA } from "../../parsers/agenda-pdf/printed-notice.js";
import { packetAgendaPages } from "../../parsers/agenda-pdf/printed-packet.js";
import {
  buildCivicClerkEventsUrl,
  buildCivicClerkMeetingFileUrl,
  buildCivicClerkMeetingUrl,
  buildCivicClerkPortalEventUrl,
} from "@councilalerts/civic-sources";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { linksAgainst } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import {
  decodeCivicClerkEventMedia,
  decodeCivicClerkEventsPage,
  decodeCivicClerkMeetingItems,
} from "./decode.js";
import type { CivicClerkEvent } from "./decode.js";
import { isGeneratedFileList, linkedListAgenda } from "./generated-file-list.js";
import { civicClerkTreeListsPacketReport, projectCivicClerkAgendaItems } from "./items.js";
import type { CivicClerkAgenda, CivicClerkPacket } from "./items.js";
import { buildCivicClerkEventMediaUrl } from "./event-media-url.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";

export interface CivicClerkMeetingFiles {

  readonly agendaFileId: number | null;

  readonly packetFileId: number | null;
}

export interface CivicClerkClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.CivicClerk;

  readonly tenant: string;

  fetchEvents(categoryId: number): Promise<readonly CivicClerkEvent[]>;

  fetchAgendaItems(agendaId: number, files: CivicClerkMeetingFiles): Promise<CivicClerkAgenda>;

  fetchAgendaFileItems(agendaFileId: number, packetFileId: number | null): Promise<PrintedAgenda>;

  fetchRecordingUrl(event: CivicClerkEvent): Promise<string | null>;

  listedRecording(event: CivicClerkEvent): string | null;

  meetingFileUrl(fileId: number): string;

  portalEventUrl(eventId: number): string;
}

async function getOk(http: HttpClient, url: string, label: string): Promise<HttpResponse> {
  return requireOk(await http.get(url), `CivicClerk ${label} fetch failed`, url);
}

async function getJson(http: HttpClient, url: string, label: string): Promise<unknown> {
  const parsed: unknown = JSON.parse((await getOk(http, url, label)).body);
  return parsed;
}

export function createRealCivicClerkClient(
  apiBase: string,
  portalBase: string,
  city: string,
  tenant: string,
  http: HttpClient,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): CivicClerkClient {
  const fetchEvents = async (categoryId: number): Promise<readonly CivicClerkEvent[]> => {
    const events: CivicClerkEvent[] = [];
    let url: string | null = buildCivicClerkEventsUrl(apiBase, categoryId);
    while (url !== null) {
      const page = decodeCivicClerkEventsPage(await getJson(http, url, "Events"));
      events.push(...page.events);
      if (page.nextLink !== null && !page.nextLink.startsWith(`${apiBase}/Events?`)) {
        throw new Error(
          `CIVICCLERK_NEXTLINK_FOREIGN: the Events continuation ${page.nextLink} ` +
            `is not under ${apiBase}/Events`,
        );
      }
      url = page.nextLink;
    }
    return Object.freeze(events);
  };

  const openMeetingFile = async (fileId: number): Promise<OpenPdf | null> => {
    const { bytes } = await getOk(http, buildCivicClerkMeetingFileUrl(apiBase, fileId), "meeting file");
    return isPdfBytes(bytes) ? openPdf(bytes) : null;
  };

  const readPacket = async (packetFileId: number, agendaFileId: number | null): Promise<CivicClerkPacket | null> => {
    const packet = await openMeetingFile(packetFileId);
    if (packet === null) {
      return null;
    }
    const { outline, pageCount } = packet;
    const agenda = agendaFileId === null ? null : await openMeetingFile(agendaFileId);
    const agendaPages = agenda === null ? 0 : await packetAgendaPages(packet, agenda.pageCount);
    await agenda?.close();
    await packet.close();
    return { url: buildCivicClerkMeetingFileUrl(apiBase, packetFileId), outline, pageCount, agendaPages };
  };

  const agendaAsPacket = async (agendaFileId: number): Promise<CivicClerkPacket | null> => {
    const url = buildCivicClerkMeetingFileUrl(apiBase, agendaFileId);
    const { bytes } = await getOk(http, url, "meeting file");
    if (!isPdfBytes(bytes)) {
      return null;
    }
    const pdf = await openPdf(bytes);
    const { outline, pageCount } = pdf;
    await pdf.close();
    if (outline.length === 0) {
      return null;
    }
    const agendaPages = printedAgendaPages(await itemizeAgendaPdf(bytes));
    return { url, outline, pageCount, agendaPages };
  };

  const packetOf = async (files: CivicClerkMeetingFiles): Promise<CivicClerkPacket | null> => {
    if (files.packetFileId !== null) {
      return readPacket(files.packetFileId, files.agendaFileId);
    }
    return files.agendaFileId === null ? null : agendaAsPacket(files.agendaFileId);
  };

  const fetchAgendaItems = async (agendaId: number, files: CivicClerkMeetingFiles): Promise<CivicClerkAgenda> => {
    const url = buildCivicClerkMeetingUrl(apiBase, agendaId);
    const nodes = decodeCivicClerkMeetingItems(await getJson(http, url, "Meetings"));
    const packet = civicClerkTreeListsPacketReport(nodes) ? await packetOf(files) : null;
    return projectCivicClerkAgendaItems(nodes, apiBase, agendaId, packet, classifyFile);
  };

  const separatePdf = async (url: string): Promise<{ readonly url: string; readonly bytes: Uint8Array } | null> => {
    const { bytes } = await getOk(http, url, "meeting file");
    return isPdfBytes(bytes) ? { url, bytes } : null;
  };

  const fetchAgendaFileItems = async (
    agendaFileId: number,
    packetFileId: number | null,
  ): Promise<PrintedAgenda> => {
    const agendaUrl = buildCivicClerkMeetingFileUrl(apiBase, agendaFileId);
    const { bytes } = await getOk(http, agendaUrl, "meeting file");
    if (!isPdfBytes(bytes)) {
      return NO_PRINTED_AGENDA;
    }
    const linkedUrl = await linkedListAgenda(bytes);
    const linked = linkedUrl === null ? null : await separatePdf(linkedUrl);
    if (linked !== null) {

      return itemizePrintedAgenda(linked.bytes, linksAgainst(linked.url), { url: linked.url, bytes: null });
    }
    const packet =
      packetFileId === null
        ? { url: agendaUrl, bytes: null }
        : await separatePdf(buildCivicClerkMeetingFileUrl(apiBase, packetFileId));
    if (packet !== null && packet.bytes !== null && (await isGeneratedFileList(bytes))) {

      return itemizePrintedAgenda(packet.bytes, linksAgainst(packet.url), { url: packet.url, bytes: null });
    }
    return itemizePrintedAgenda(bytes, linksAgainst(agendaUrl), packet);
  };

  const fetchRecordingUrl = async (event: CivicClerkEvent): Promise<string | null> => {
    const direct = event.externalMediaUrl ?? event.hostedMediaUrl;
    if (direct !== null || !event.hostsRecording) {
      return direct;
    }
    return decodeCivicClerkEventMedia(await getJson(http, buildCivicClerkEventMediaUrl(apiBase, event.id), "EventsMedia"));
  };

  const listedRecording = (event: CivicClerkEvent): string | null => {
    const direct = event.externalMediaUrl ?? event.hostedMediaUrl;
    if (direct !== null || !event.hostsRecording) {
      return direct;
    }
    return buildCivicClerkEventMediaUrl(apiBase, event.id);
  };

  return {
    platform: MeetingPlatform.CivicClerk,
    city,
    tenant,
    fetchEvents,
    fetchAgendaItems,
    fetchAgendaFileItems,
    fetchRecordingUrl,
    listedRecording,
    meetingFileUrl: (fileId: number): string => buildCivicClerkMeetingFileUrl(apiBase, fileId),
    portalEventUrl: (eventId: number): string => buildCivicClerkPortalEventUrl(portalBase, eventId),
  };
}
