import type { OpenCitiesAgendaHost } from "@councilalerts/civic-sources";
import { requireMatchGroup, requireString, joinIsoDate, MONTH_NAMES } from "@councilalerts/shared";
import { cleanText, loadHtml } from "../html-dom.js";

const PRINTED_DATE = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/;

const MEETING_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface OpenCitiesDocumentGroup {

  readonly heading: string;

  readonly urls: readonly string[];
}

export interface OpenCitiesMeetingPage {

  readonly url: string;

  readonly date: string;

  readonly meetingType: string;

  readonly groups: readonly OpenCitiesDocumentGroup[];
}

export function openCitiesMeetingPageUrl(host: OpenCitiesAgendaHost, date: string): string {
  const match = MEETING_DATE.exec(date);
  const name = match === null ? undefined : MONTH_NAMES[Number(requireMatchGroup(match, 2)) - 1];
  if (match === null || name === undefined) {
    throw new Error(`OPENCITIES_DATE_INVALID: "${date}" is not a YYYY-MM-DD meeting date`);
  }
  const year = requireMatchGroup(match, 1);
  return `${host.baseUrl.replace(/\/+$/, "")}${host.meetingsPath}/${year}/${name}-${String(Number(requireMatchGroup(match, 3)))}-${year}`;
}

function printedDate(printed: string, url: string): string {
  const match = PRINTED_DATE.exec(printed);
  const month = match === null ? 0 : MONTH_NAMES.indexOf(requireMatchGroup(match, 1)) + 1;
  if (match === null || month === 0) {
    throw new Error(`OPENCITIES_PAGE_MALFORMED: ${url} prints its meeting date as "${printed}"`);
  }
  return joinIsoDate(requireMatchGroup(match, 3), month, requireMatchGroup(match, 2));
}

export function readOpenCitiesMeetingPage(html: string, url: string): OpenCitiesMeetingPage {
  const $ = loadHtml(html);
  const meeting = $("div.obj-meeting").first();
  const field = (label: string): string | null => {
    const item = meeting
      .find(".minutes-details-list li")
      .toArray()
      .find((li) => cleanText($(li).find(".field-label")) === label);
    return item === undefined ? null : cleanText($(item).find(".field-value"));
  };
  const date = field("Meeting Date");
  const meetingType = field("Meeting Type");
  if (date === null || meetingType === null) {
    throw new Error(`OPENCITIES_PAGE_MALFORMED: ${url} holds no meeting's date and type`);
  }
  const groups = meeting
    .find("div.meeting-document")
    .toArray()
    .map((group) => ({
      heading: cleanText($(group).find("h2").first()),
      urls: $(group)
        .find("a.document[href]")
        .toArray()
        .map((anchor) => new URL(requireString($(anchor).attr("href"), "OpenCities document href"), url).toString()),
    }));
  return { url, date: printedDate(date, url), meetingType, groups };
}
