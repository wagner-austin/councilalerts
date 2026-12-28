import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import { MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { fetchPrintedAgenda } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import { parseDestinyAgenda } from "./agenda.js";
import type { DestinyAgenda } from "./agenda.js";
import { parseDestinyMonth, parseDestinyYears } from "./listing.js";
import type { DestinyMeeting } from "./listing.js";
import { parseDestinyMemo } from "./memo.js";
import type { DestinyMemo } from "./memo.js";
import { buildDestinyListingUrl } from "@councilalerts/civic-sources";
import { resolveSiteUrl } from "../site-url.js";

const MONTHS: readonly number[] = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

export interface DestinyClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.Destiny;

  fetchMeetings(meetingType: string): Promise<readonly DestinyMeeting[]>;

  fetchAgenda(href: string): Promise<DestinyAgenda>;

  fetchMemo(href: string): Promise<DestinyMemo>;

  readMinutes(url: string): Promise<PrintedAgenda>;

  resolveUrl(href: string): string;
}

function byDateThenSeq(a: DestinyMeeting, b: DestinyMeeting): number {
  if (a.date !== b.date) {
    return a.date < b.date ? -1 : 1;
  }
  return Number(a.seq) - Number(b.seq);
}

export function createRealDestinyClient(
  base: string,
  agencyId: string,
  city: string,
  http: HttpClient,
): DestinyClient {
  const fetchPage = async (url: string): Promise<string> =>
    requireOk(await http.get(url), "AgendaQuick fetch failed", url).body;

  const fetchMeetings = async (meetingType: string): Promise<readonly DestinyMeeting[]> => {
    const years = parseDestinyYears(await fetchPage(buildDestinyListingUrl(base, agencyId, meetingType, null)));
    const bySeq = new Map<string, DestinyMeeting>();
    for (const year of years) {
      for (const month of MONTHS) {
        const url = buildDestinyListingUrl(base, agencyId, meetingType, { year, month });
        for (const meeting of parseDestinyMonth(await fetchPage(url))) {
          if (bySeq.has(meeting.seq)) {
            throw new Error(`DESTINY_LISTING_DUPLICATE: seq ${meeting.seq} is listed twice, again at ${url}`);
          }
          bySeq.set(meeting.seq, meeting);
        }
      }
    }
    return Object.freeze([...bySeq.values()].sort(byDateThenSeq));
  };

  return {
    platform: MeetingPlatform.Destiny,
    city,
    fetchMeetings,
    fetchAgenda: async (href: string): Promise<DestinyAgenda> =>
      parseDestinyAgenda(await fetchPage(resolveSiteUrl(base, href))),
    fetchMemo: async (href: string): Promise<DestinyMemo> =>
      parseDestinyMemo(await fetchPage(resolveSiteUrl(base, href))),
    readMinutes: (url: string): Promise<PrintedAgenda> => fetchPrintedAgenda(http, url),
    resolveUrl: (href: string): string => resolveSiteUrl(base, href),
  };
}
