import { requireMatchGroup } from "@councilalerts/shared";

import type { WordpressPage } from "./pages.js";
import type { FileRootMove } from "@councilalerts/civic-sources";
import type { YearPageMeeting, YearPagePassedOver } from "./year-page.js";
import { readYearPage } from "./year-page.js";

export interface YearPageArchive {

  readonly years: readonly number[];

  readonly meetings: readonly YearPageMeeting[];

  readonly passedOver: readonly YearPagePassedOver[];
}

export function readYearPageArchive(
  pages: readonly WordpressPage[],
  yearPageTitle: RegExp,
  moves: readonly FileRootMove[],
): YearPageArchive {
  const yearPages = pages
    .map((page) => ({ page, match: yearPageTitle.exec(page.title) }))
    .flatMap(({ page, match }) => (match === null ? [] : [{ page, year: Number(requireMatchGroup(match, 1)) }]))
    .sort((a, b) => b.year - a.year);
  if (yearPages.length === 0) {
    throw new Error(`WORDPRESS_YEAR_PAGES_MALFORMED: no page's title matches ${String(yearPageTitle)}`);
  }

  const meetings: YearPageMeeting[] = [];
  const passedOver: YearPagePassedOver[] = [];
  const years: number[] = [];
  for (const { page, year } of yearPages) {
    if (years.includes(year)) {
      throw new Error(`WORDPRESS_YEAR_PAGES_MALFORMED: two year pages are titled for ${String(year)}`);
    }
    years.push(year);
    const reading = readYearPage(page, year, pages.filter((p) => p.parent === page.id), moves);
    meetings.push(...reading.meetings);
    passedOver.push(...reading.passedOver);
  }
  return {
    years: Object.freeze(years),
    meetings: Object.freeze(meetings.sort((a, b) => a.key.localeCompare(b.key))),
    passedOver: Object.freeze(passedOver),
  };
}
