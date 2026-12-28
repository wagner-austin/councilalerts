import type { HttpClient, HttpResponse, OpenPdf, MeetingPlatformClient } from "@councilalerts/shared";
import { isPdfBytes, MeetingPlatform, openPdf } from "@councilalerts/shared";
import { readAgendaLinkAddendum } from "./addendum.js";
import type { AgendaLinkAddendumReading } from "./addendum.js";
import { decodeAgendaLinkAgenda } from "./agenda.js";
import type { AgendaLinkAgenda, AgendaLinkItem } from "./agenda.js";
import type { AgendaLinkFile } from "./files.js";
import { decodeAgendaLinkMeetings } from "./listing.js";
import type { AgendaLinkMeeting } from "./listing.js";
import { decodeAgendaLinkMinutes } from "./minutes.js";
import type { AgendaLinkMinutes } from "./minutes.js";
import { readAgendaLinkPacket } from "./packet.js";
import type { AgendaLinkPacketReading } from "./packet.js";
import { discoverAgendaLinkToken } from "./token.js";
import { decodeAgendaLinkTopic } from "./topic.js";
import type { AgendaLinkTopicDocuments } from "./topic.js";

export interface AgendaLinkClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.AgendaLink;

  listYear(year: number): Promise<readonly AgendaLinkMeeting[]>;

  getAgenda(id: string): Promise<AgendaLinkAgenda>;

  getMinutes(id: string): Promise<AgendaLinkMinutes>;

  getTopicDocuments(id: string): Promise<AgendaLinkTopicDocuments>;

  readPacket(url: string, meetingDate: string, items: readonly AgendaLinkItem[]): Promise<AgendaLinkPacketReading | null>;

  readAddendum(file: AgendaLinkFile, meetingDate: string, items: readonly AgendaLinkItem[]): Promise<AgendaLinkAddendumReading | null>;

  meetingUrl(id: string): string;
}

export function createRealAgendaLinkClient(
  city: string,
  apiUrl: string,
  siteUrl: string,
  client: string,
  http: HttpClient,
): AgendaLinkClient {
  const read = async (url: string, headers: Readonly<Record<string, string>>): Promise<HttpResponse> => {
    const response = await http.get(url, { headers });
    if (response.status !== 200) {
      throw new Error(`AGENDALINK_REQUEST_FAILED: HTTP ${String(response.status)} for ${url}`);
    }
    return response;
  };
  let token: Promise<string> | undefined;
  const bearer = (): Promise<string> => {
    token ??= read(`${siteUrl}/engage-v2/${client}`, { accept: "text/html" }).then((page) =>
      discoverAgendaLinkToken(page.body, async (path) => (await read(`${siteUrl}${path}`, {})).body),
    );
    return token;
  };
  const api = async (path: string): Promise<unknown> => {
    const response = await read(`${apiUrl}${path}`, {
      accept: "application/json",
      authorization: `Bearer ${await bearer()}`,
      origin: siteUrl,
    });
    return JSON.parse(response.body);
  };

  const readPdf = async <T>(url: string, reader: (pdf: OpenPdf) => Promise<T>): Promise<T | null> => {
    const { bytes } = await read(url, {});
    if (!isPdfBytes(bytes)) {
      return null;
    }
    const pdf = await openPdf(bytes);
    try {
      return await reader(pdf);
    } finally {
      await pdf.close();
    }
  };
  return {
    platform: MeetingPlatform.AgendaLink,
    city,
    async listYear(year: number): Promise<readonly AgendaLinkMeeting[]> {
      const query = new URLSearchParams({ span: String(year), department: "all" }).toString();
      return decodeAgendaLinkMeetings(await api(`/api/engage/agendas/${client}?${query}`), client);
    },
    async getAgenda(id: string): Promise<AgendaLinkAgenda> {
      return decodeAgendaLinkAgenda(await api(`/api/engage/agenda/${id}`));
    },
    async getMinutes(id: string): Promise<AgendaLinkMinutes> {
      return decodeAgendaLinkMinutes(await api(`/api/engage/minutes/${id}`));
    },
    async getTopicDocuments(id: string): Promise<AgendaLinkTopicDocuments> {
      return decodeAgendaLinkTopic(await api(`/api/topics/overview/${id}`));
    },
    async readPacket(url: string, meetingDate: string, items: readonly AgendaLinkItem[]): Promise<AgendaLinkPacketReading | null> {
      return readPdf(url, (pdf) => readAgendaLinkPacket(pdf, meetingDate, items));
    },
    async readAddendum(file: AgendaLinkFile, meetingDate: string, items: readonly AgendaLinkItem[]): Promise<AgendaLinkAddendumReading | null> {
      return readPdf(file.url, (pdf) => readAgendaLinkAddendum(pdf, file.name, meetingDate, items));
    },
    meetingUrl(id: string): string {
      return `${siteUrl}/engage-v2/${client}/${id}`;
    },
  };
}
