import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import { MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { fetchPrintedAgenda } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import { parseRevizeDetail } from "./detail.js";
import type { RevizeDetail } from "./detail.js";
import { parseRevizeListing } from "./listing.js";
import type { RevizeListing } from "./listing.js";

export interface RevizeClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.Revize;

  fetchListing(): Promise<RevizeListing>;

  fetchDetail(base: string, href: string): Promise<RevizeDetail>;

  readAgenda(agendaUrl: string): Promise<PrintedAgenda>;
}

export function resolveRevizeUrl(base: string, href: string): string {
  return new URL(href, base).toString();
}

export function createRealRevizeClient(listingUrl: string, city: string, http: HttpClient): RevizeClient {
  const fetchPage = async (url: string): Promise<string> =>
    requireOk(await http.get(url), "Revize fetch failed", url).body;
  return {
    platform: MeetingPlatform.Revize,
    city,
    fetchListing: async (): Promise<RevizeListing> => parseRevizeListing(await fetchPage(listingUrl)),
    fetchDetail: async (base: string, href: string): Promise<RevizeDetail> =>
      parseRevizeDetail(await fetchPage(resolveRevizeUrl(base, href))),
    readAgenda: (agendaUrl: string): Promise<PrintedAgenda> => fetchPrintedAgenda(http, agendaUrl),
  };
}
