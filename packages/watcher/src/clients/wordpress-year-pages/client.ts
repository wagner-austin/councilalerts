import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import { MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import type { WordpressPage, WordpressPageListPage } from "./pages.js";
import { fetchPrintedAgenda } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import { decodeWordpressPageListPage } from "./pages.js";

const WP_REST_NAMESPACE = "wp/v2";

const WP_REST_MAX_PER_PAGE = 100;

const PAGE_FIELDS = "id,parent,slug,link,title,content";

const REQUEST_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  accept: "application/json",
  "user-agent": "councilalerts-watcher/1.0 (+wordpress-year-pages)",
});

export interface WordpressYearPagesClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.WordpressYearPages;

  fetchAllPages(): Promise<readonly WordpressPage[]>;

  readAgenda(agendaUrl: string): Promise<PrintedAgenda>;
}

export function buildPageListingUrl(baseUrl: string, page: number): string {
  const path = new URL(`/wp-json/${WP_REST_NAMESPACE}/pages`, baseUrl).toString();
  return `${path}?per_page=${String(WP_REST_MAX_PER_PAGE)}&page=${String(page)}&_fields=${PAGE_FIELDS}`;
}

export function createRealWordpressYearPagesClient(
  baseUrl: string,
  city: string,
  http: HttpClient,
): WordpressYearPagesClient {
  const fetchListingPage = async (page: number): Promise<WordpressPageListPage> => {
    const url = buildPageListingUrl(baseUrl, page);
    const response = requireOk(await http.get(url, { headers: REQUEST_HEADERS }), "WordPress page listing failed", url);
    const body: unknown = JSON.parse(response.body);
    return decodeWordpressPageListPage(body, response.headers, `wordpress-year-pages[${city}] page ${String(page)}`);
  };
  return {
    platform: MeetingPlatform.WordpressYearPages,
    city,
    async fetchAllPages(): Promise<readonly WordpressPage[]> {
      const first = await fetchListingPage(1);
      const pages = [...first.pages];
      for (let page = 2; page <= first.totalPages; page += 1) {
        pages.push(...(await fetchListingPage(page)).pages);
      }
      if (pages.length !== first.total) {
        throw new Error(
          `WORDPRESS_YEAR_PAGES_LISTING_CHANGED: walked ${String(pages.length)} pages where the first listing page reported ${String(first.total)}`,
        );
      }
      return Object.freeze(pages);
    },
    readAgenda: (agendaUrl: string): Promise<PrintedAgenda> => fetchPrintedAgenda(http, agendaUrl),
  };
}
