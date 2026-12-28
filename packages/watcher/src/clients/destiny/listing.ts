import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { requireMatchGroup } from "@councilalerts/shared";
import { cleanText, loadHtml } from "../html-dom.js";

export enum DestinyAgendaKind {

  Page = "page",

  Packet = "packet",
}

export interface DestinyAgendaLink {

  readonly kind: DestinyAgendaKind;

  readonly href: string;
}

export interface DestinyMeeting {

  readonly seq: string;

  readonly date: string;

  readonly name: string;

  readonly agenda: DestinyAgendaLink;

  readonly videoHref: string | null;
}

const AGENDA_SEQ = /[?&]dsp=ag&seq=(\d+)(?:&|$)/;

const PACKET_SEQ = /\/AGENDApacket_[^/]*_(\d+)\.pdf$/;

const TITLE_DATE = /\((\d{2})\/(\d{2})\/(\d{4})\)(?: - opens in new window)?$/;

const YEAR = /^\d{4}$/;

export function parseDestinyYears(html: string): readonly number[] {
  const $ = loadHtml(html);
  const options = $('select[name="get_year"] option').toArray();
  if (options.length === 0) {
    throw new Error("DESTINY_LISTING_MALFORMED: the page has no year selector, or it offers no year");
  }
  return Object.freeze(
    options.map((option) => {
      const value = String($(option).attr("value"));
      if (!YEAR.test(value)) {
        throw new Error(`DESTINY_LISTING_MALFORMED: year option "${value}" is not a year`);
      }
      return Number(value);
    }),
  );
}

function agendaLinkOf(href: string): { readonly agenda: DestinyAgendaLink; readonly seq: string } {
  const page = AGENDA_SEQ.exec(href);
  if (page !== null) {
    return { agenda: { kind: DestinyAgendaKind.Page, href }, seq: requireMatchGroup(page, 1) };
  }
  const packet = PACKET_SEQ.exec(href);
  if (packet !== null) {
    return { agenda: { kind: DestinyAgendaKind.Packet, href }, seq: requireMatchGroup(packet, 1) };
  }
  throw new Error(`DESTINY_LISTING_MALFORMED: agenda link "${href}" names neither an agenda page's seq nor a packet`);
}

function parseRow($: CheerioAPI, row: Element): DestinyMeeting {
  const cells = $(row).children("td");
  const link = cells.eq(0).find("a").first();
  const href = link.attr("href");
  if (href === undefined) {
    throw new Error(`DESTINY_LISTING_MALFORMED: meeting row "${cleanText($(row))}" has no agenda link`);
  }
  const { agenda, seq } = agendaLinkOf(href);
  const title = String(link.attr("title")).trim();
  const date = TITLE_DATE.exec(title);
  if (date === null) {
    throw new Error(`DESTINY_LISTING_MALFORMED: agenda title "${title}" ends in no (MM/DD/YYYY) date`);
  }
  const name = cleanText(cells.eq(1));
  if (name === "") {
    throw new Error(`DESTINY_LISTING_MALFORMED: meeting row for seq ${seq} names no meeting`);
  }
  const video = cells.eq(3).find('a[target="swagit"]').attr("href");
  return {
    seq,
    date: `${requireMatchGroup(date, 3)}-${requireMatchGroup(date, 1)}-${requireMatchGroup(date, 2)}`,
    name,
    agenda,
    videoHref: video === undefined ? null : video,
  };
}

export function parseDestinyMonth(html: string): readonly DestinyMeeting[] {
  const $ = loadHtml(html);
  const table = $("table#meeting-table");
  if (table.length === 0) {
    throw new Error("DESTINY_LISTING_MALFORMED: the page has no table#meeting-table");
  }
  const rows = table.children("tbody").children("tr").toArray();
  const nothingFound = table.find("td#nothingFound").length > 0;
  if (nothingFound && rows.length > 0) {
    throw new Error(
      `DESTINY_LISTING_MALFORMED: the "nothing found" notice shares the table with ${String(rows.length)} meeting row(s)`,
    );
  }
  if (!nothingFound && rows.length === 0) {
    throw new Error('DESTINY_LISTING_MALFORMED: the table lists no meeting and carries no "nothing found" notice');
  }
  return Object.freeze(rows.map((row) => parseRow($, row)));
}
