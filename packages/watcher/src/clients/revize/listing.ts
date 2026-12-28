import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { requireMatchGroup, fullYear, joinIsoDate } from "@councilalerts/shared";
import { cleanText, loadHtml } from "../html-dom.js";

export interface RevizeMeeting {

  readonly recordId: string;

  readonly date: string;

  readonly name: string;

  readonly agendaHref: string;

  readonly minutesHref: string | null;

  readonly detailHref: string | null;
}

export interface RevizeListing {

  readonly base: string;

  readonly meetings: readonly RevizeMeeting[];
}

const RECORD_ANCHOR = /^agendas_minutes_rz(\d+)$/;

const DETAIL_PAGE = /^agenda_details_T\d+_R(\d+)\.php$/;

const DATE_AND_NAME = /^(\d{2})\/(\d{2})\/(\d{2})\s+(\S.*)$/;

function parseRow($: CheerioAPI, anchor: Element): RevizeMeeting {
  const anchorName = String($(anchor).attr("name"));
  const record = RECORD_ANCHOR.exec(anchorName);
  if (record === null) {
    throw new Error(`REVIZE_LISTING_MALFORMED: record anchor "${anchorName}" names no numeric id`);
  }
  const recordId = requireMatchGroup(record, 1);
  const row = $(anchor).closest("tr");
  const heading = cleanText(row.children("td").first());
  const opening = DATE_AND_NAME.exec(heading);
  if (opening === null) {
    throw new Error(`REVIZE_LISTING_MALFORMED: record ${recordId} opens with "${heading}", not MM/DD/YY and a name`);
  }
  const links = new Map<string, string>();
  for (const link of row.find("a[href]").toArray()) {
    const label = cleanText($(link));
    if (label !== "Agenda" && label !== "Minutes" && label !== "More...") {
      throw new Error(`REVIZE_LISTING_MALFORMED: record ${recordId} links a file labelled "${label}"`);
    }
    if (links.has(label)) {
      throw new Error(`REVIZE_LISTING_MALFORMED: record ${recordId} links "${label}" twice`);
    }
    links.set(label, String($(link).attr("href")));
  }
  const agendaHref = links.get("Agenda");
  if (agendaHref === undefined) {
    throw new Error(`REVIZE_LISTING_MALFORMED: record ${recordId} links no agenda`);
  }
  const minutesHref = links.get("Minutes");
  const detailHref = links.get("More...");
  if (detailHref !== undefined && DETAIL_PAGE.exec(detailHref)?.[1] !== recordId) {
    throw new Error(`REVIZE_LISTING_MALFORMED: record ${recordId}'s "More..." link "${detailHref}" is not its detail page`);
  }
  return {
    recordId,
    date: joinIsoDate(fullYear(requireMatchGroup(opening, 3)), requireMatchGroup(opening, 1), requireMatchGroup(opening, 2)),
    name: requireMatchGroup(opening, 4),
    agendaHref,
    minutesHref: minutesHref === undefined ? null : minutesHref,
    detailHref: detailHref === undefined ? null : detailHref,
  };
}

export function parseRevizeListing(html: string): RevizeListing {
  const $ = loadHtml(html);
  const base = $("base[href]").first().attr("href");
  if (base === undefined) {
    throw new Error("REVIZE_LISTING_MALFORMED: the page has no <base href> to resolve its links against");
  }

  const anchors = $('tr a[name^="agendas_minutes_rz"]').toArray();
  if (anchors.length === 0) {
    throw new Error("REVIZE_LISTING_MALFORMED: the page has no meeting row with an agendas_minutes record anchor");
  }
  return { base, meetings: Object.freeze(anchors.map((anchor) => parseRow($, anchor))) };
}
