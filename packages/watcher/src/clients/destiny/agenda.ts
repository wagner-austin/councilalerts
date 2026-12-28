import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode, Element } from "domhandler";

import { htmlToVisibleLines } from "@councilalerts/shared";
import { readPrintedNotice, readPrintedSitting } from "../../parsers/agenda-pdf/printed-notice.js";
import { cleanText, loadHtml } from "../html-dom.js";
import type { MeetingType } from "@councilalerts/civic-sources";
import { collapseWhitespace } from "../printed-text.js";

export interface DestinyAgendaEntry {

  readonly number: string;

  readonly title: string;

  readonly section: string | null;

  readonly description: string | null;

  readonly memoHref: string | null;
}

export interface DestinyAgenda {

  readonly packetHref: string | null;

  readonly notice: MeetingType | null;

  readonly sitting: MeetingType | null;

  readonly entries: readonly DestinyAgendaEntry[];

  readonly memoLinks: readonly DestinyMemoLink[];
}

export interface DestinyMemoLink {

  readonly href: string;

  readonly title: string;
}

const ITEM_NUMBER = /^\d{1,3}\.$/;

const MEMO_LINK = 'a.ai_link[href*="dsp=agm&"]';

const LABEL_COLON = /:(?!\d)/;

const ADJOURNMENT = /^ADJOURNMENT\b/i;

function headingsOf(cell: Cheerio<Element>, boldHeadingPage: boolean): readonly string[] {
  const underlined = underlinedHeadings(cell);
  if (underlined.length > 0) {
    return underlined;
  }
  const runs = cell.find("strong");
  const first = cleanText(runs.first());
  if (boldHeadingPage && opensOnBoldHeading(cell, first)) {
    return [first.replace(TRAILING_COLON, "")];
  }
  const bold = cleanText(runs.eq(1)) === ":" ? `${first}:` : first;
  if (!bold.endsWith(":")) {
    return [];
  }
  return bold
    .split(LABEL_COLON)
    .map((label) => label.trim())
    .filter((label) => label !== "");
}

const UNDERLINED = "u, :not(a)[style*='text-decoration'][style*='underline']";

const UPPER_CASE_RUN = /^[^a-z]*[A-Z][^a-z]*$/;

function underlinedHeadings(cell: Cheerio<Element>): readonly string[] {
  const runs = cell.find(UNDERLINED);
  const headings: string[] = [];
  for (let index = 0; index < runs.length; index += 1) {
    const run = runs.eq(index);
    const text = cleanText(run);
    const outermost = run.parentsUntil(cell, UNDERLINED).length === 0;
    if (outermost && text !== "" && (headings.length === 0 || UPPER_CASE_RUN.test(text))) {
      headings.push(text);
    }
  }
  return headings;
}

const LOWER_CASE_WORD = /^[a-z]/;

const TRAILING_COLON = /\s*:$/;

const BARE_ADJOURNMENT = /^ADJOURNMENT$/i;

function setsHeadingsInBold($: CheerioAPI, rows: readonly Element[]): boolean {
  return (
    $(rows).find(UNDERLINED).length > 0 ||
    rows.some((row) => {
      const cell = $(row).children("td").last();
      const first = cleanText(cell.find("strong").first());
      return BARE_ADJOURNMENT.test(first) && opensOnBoldHeading(cell, first);
    })
  );
}

function opensOnBoldHeading(cell: Cheerio<Element>, bold: string): boolean {
  const text = cleanText(cell);
  return (
    bold !== "" &&
    bold === bold.toUpperCase() &&
    text.startsWith(bold) &&
    !LOWER_CASE_WORD.test(text.slice(bold.length).trim()) &&
    cell.find("table").length === 0
  );
}

function memoTitle(link: Cheerio<AnyNode>): string {
  const bold = cleanText(link.find("strong").first());
  return bold !== "" ? bold : cleanText(link);
}

function requireTitle(title: string, where: string): string {
  if (title === "") {
    throw new Error(`DESTINY_AGENDA_MALFORMED: item ${where} has no title`);
  }
  return title;
}

interface DescribedHeading {
  readonly heading: string;
  readonly description: string | null;
}

function describeHeadings(headings: readonly string[], text: string): readonly DescribedHeading[] {
  let cursor = 0;
  const placed = headings.map((heading) => {
    const start = text.indexOf(heading, cursor);
    cursor = start + heading.length;
    return { heading, start };
  });
  return placed.map(({ heading, start }, index) => {
    const end = placed[index + 1]?.start ?? text.length;
    const before = index === 0 ? text.slice(0, start) : "";
    const own = text.slice(start + heading.length, end).replace(/^:/, "");
    const description = collapseWhitespace(`${before} ${own}`);
    return { heading, description: description === "" ? null : description };
  });
}

function walkRows($: CheerioAPI, rows: readonly Element[]): readonly DestinyAgendaEntry[] {
  const entries: DestinyAgendaEntry[] = [];
  let section: string | null = null;

  let childless: DestinyAgendaEntry | null = null;

  let adjourned = false;
  const boldHeadingPage = setsHeadingsInBold($, rows);
  for (const row of rows) {
    const cells = $(row).children("td");
    const last = cells.last();
    const memo = last.find(MEMO_LINK).first();
    const memoHref = memo.attr("href");
    const number = cleanText(cells.eq(1));
    if (cells.length > 2 && ITEM_NUMBER.test(number)) {
      childless = null;
      entries.push({
        number,
        title: requireTitle(memoHref === undefined ? cleanText(last) : memoTitle(memo), number),
        section,
        description: null,
        memoHref: memoHref === undefined ? null : memoHref,
      });
    } else if (cells.first().attr("colspan") === "5") {
      const previous = entries.pop();
      if (previous === undefined) {
        throw new Error(`DESTINY_AGENDA_MALFORMED: description "${cleanText(last)}" comes before any item`);
      }

      const text = cleanText(last);
      entries.push({ ...previous, description: previous.description === null ? text : `${previous.description} ${text}` });
    } else if (memoHref !== undefined) {
      childless = null;
      entries.push({
        number: "",
        title: requireTitle(memoTitle(memo), memoHref),
        section,
        description: null,
        memoHref,
      });
    } else {
      for (const { heading, description } of describeHeadings(headingsOf(last, boldHeadingPage), cleanText(last))) {
        if (childless !== null) entries.push(childless);
        childless = null;
        if (!adjourned) {
          section = heading;
          childless = { number: "", title: heading, section: null, description, memoHref: null };
          adjourned = ADJOURNMENT.test(heading);
        }
      }
    }
  }
  if (childless !== null) entries.push(childless);
  return entries;
}

export function parseDestinyAgenda(html: string): DestinyAgenda {
  const $ = loadHtml(html);
  const table = $("table.no-reflow");
  if (table.length === 0) {
    throw new Error("DESTINY_AGENDA_MALFORMED: the page has no table.no-reflow agenda");
  }
  const packet = $("a#pdf").attr("href");
  const rows = table.first().children("tbody").children("tr").toArray();

  const notice = readPrintedNotice(rows.slice(0, 1).map((row) => cleanText($(row))));
  const memoLinks = table
    .first()
    .find(MEMO_LINK)
    .toArray()
    .map((link): DestinyMemoLink => ({ href: String($(link).attr("href")), title: memoTitle($(link)) }));
  return {
    packetHref: packet === undefined ? null : packet,
    notice,
    sitting: readPrintedSitting(htmlToVisibleLines(html)),
    entries: Object.freeze(notice === null ? walkRows($, rows) : []),
    memoLinks: Object.freeze(notice === null ? memoLinks : []),
  };
}
