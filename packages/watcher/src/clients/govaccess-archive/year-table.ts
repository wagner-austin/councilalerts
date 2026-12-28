import type { AnyNode, Element } from "domhandler";

import { parseGranicusMediaUrl } from "../granicus/media-player-parse.js";
import { extractIsoDates } from "@councilalerts/civic-sources";
import { cleanText, loadHtml } from "../html-dom.js";
import { requireIndex } from "@councilalerts/shared";

import type { Cheerio, CheerioAPI } from "cheerio";

export enum GovAccessDocumentRole {
  Agenda = "agenda",
  ActionReport = "action-report",
  Notice = "notice",
  Minutes = "minutes",
  Other = "other",
}

export interface GovAccessDocument {

  readonly role: GovAccessDocumentRole;

  readonly documentId: number;

  readonly url: string;

  readonly title: string;
}

export interface GovAccessArchiveMeeting {

  readonly key: GovAccessDocument;

  readonly date: string;

  readonly session: string | null;

  readonly keyItems: string | null;

  readonly documents: readonly GovAccessDocument[];

  readonly recordingUrl: string | null;
}

export interface GovAccessPassedOver {

  readonly href: string;

  readonly text: string;
}

export interface GovAccessYearTable {

  readonly meetings: readonly GovAccessArchiveMeeting[];

  readonly passedOver: readonly GovAccessPassedOver[];
}

enum Column {
  Agenda = "Agenda",
  ActionReport = "Action Report",
  Session = "Type of meeting",
  Notice = "Notice",
  KeyItems = "Key Item(s)",
  Video = "Video",
  Minutes = "Minutes",
}

const COLUMN_ROLES: ReadonlyMap<Column, GovAccessDocumentRole> = new Map([
  [Column.ActionReport, GovAccessDocumentRole.ActionReport],
  [Column.Notice, GovAccessDocumentRole.Notice],
  [Column.Minutes, GovAccessDocumentRole.Minutes],
]);

const DOCUMENT_HREF: RegExp = /\/home\/showpublisheddocument\/(\d+)(?:[/?#]|$)/;

interface CellLink {
  readonly href: string;
  readonly text: string;
}

interface ColumnIndexes {
  readonly [Column.Agenda]: number;
  readonly [Column.ActionReport]: number;
  readonly [Column.Session]: number;
  readonly [Column.Notice]: number;
  readonly [Column.KeyItems]: number;
  readonly [Column.Video]: number;
  readonly [Column.Minutes]: number;
}

interface FoundTable {

  readonly rows: readonly Element[];

  readonly columns: ColumnIndexes;

  readonly width: number;
}

function findTable($: CheerioAPI, pageUrl: string): FoundTable {
  const tables = $("table").filter((_i, table) => $(table).find("th").toArray().some((th) => cleanText($(th)) === "Agenda"));
  if (tables.length !== 1) {
    throw new Error(
      `GOVACCESS_YEAR_TABLE_MALFORMED: ${pageUrl} holds ${String(tables.length)} tables headed "Agenda", not one`,
    );
  }
  const headings = tables.find("th").toArray().map((th) => cleanText($(th)));
  const indexOf = (column: Column): number => {
    const index = headings.indexOf(column);
    if (index === -1) {
      throw new Error(
        `GOVACCESS_YEAR_TABLE_MALFORMED: ${pageUrl}'s table has no "${column}" column (headings ${JSON.stringify(headings)})`,
      );
    }
    return index;
  };
  const columns: ColumnIndexes = {
    [Column.Agenda]: indexOf(Column.Agenda),
    [Column.ActionReport]: indexOf(Column.ActionReport),
    [Column.Session]: indexOf(Column.Session),
    [Column.Notice]: indexOf(Column.Notice),
    [Column.KeyItems]: indexOf(Column.KeyItems),
    [Column.Video]: indexOf(Column.Video),
    [Column.Minutes]: indexOf(Column.Minutes),
  };
  const rows = tables.find("tr").toArray().filter((tr) => $(tr).children("td").length > 0);
  if (rows.length === 0) {
    throw new Error(`GOVACCESS_YEAR_TABLE_MALFORMED: ${pageUrl}'s table lists no meeting`);
  }
  return { rows, columns, width: headings.length };
}

function linksOf($: CheerioAPI, cell: Cheerio<AnyNode>): readonly CellLink[] {
  return cell
    .find("a[href]")
    .toArray()
    .map((a) => ({ href: String($(a).attr("href")), text: cleanText($(a)) }));
}

function documentIdOf(href: string): number | null {
  const match = DOCUMENT_HREF.exec(href);
  return match === null ? null : Number(match[1]);
}

interface RowReading {
  readonly documents: GovAccessDocument[];
  readonly passedOver: GovAccessPassedOver[];
}

function addDocuments(
  reading: RowReading,
  links: readonly CellLink[],
  pageUrl: string,
  roleOf: (link: CellLink) => GovAccessDocumentRole,
  heading: string,
): void {
  for (const link of links) {
    const documentId = documentIdOf(link.href);
    if (documentId === null) {
      reading.passedOver.push({ href: link.href, text: link.text });
      continue;
    }
    if (reading.documents.some((d) => d.documentId === documentId)) {
      continue;
    }
    reading.documents.push({
      role: roleOf(link),
      documentId,
      url: new URL(link.href, pageUrl).href,
      title: link.text === "" ? heading : link.text,
    });
  }
}

function textOrNull(cell: Cheerio<AnyNode>): string | null {
  const text = cleanText(cell);
  return text === "" ? null : text;
}

function readRow(
  $: CheerioAPI,
  row: Element,
  table: FoundTable,
  pageUrl: string,
  passedOver: GovAccessPassedOver[],
): GovAccessArchiveMeeting {
  const cells = $(row).children("td").toArray();
  if (cells.length !== table.width) {
    throw new Error(
      `GOVACCESS_YEAR_ROW_MALFORMED: ${pageUrl} row "${cleanText($(row))}" has ${String(cells.length)} cells ` +
        `for ${String(table.width)} headings`,
    );
  }
  const cell = (column: Column): Cheerio<AnyNode> =>
    $(requireIndex(cells, table.columns[column], `${pageUrl} row "${cleanText($(row))}" ${column} cell`));
  const agendaText = cleanText(cell(Column.Agenda));
  const [date, ...others] = extractIsoDates(agendaText);
  if (date === undefined || others.length > 0) {
    throw new Error(
      `GOVACCESS_YEAR_ROW_MALFORMED: ${pageUrl} agenda cell "${agendaText}" names ` +
        `${date === undefined ? "no date" : "more than one date"}, so its meeting cannot be told`,
    );
  }
  const reading: RowReading = { documents: [], passedOver };
  const agendaRole = (link: CellLink): GovAccessDocumentRole =>
    extractIsoDates(link.text).includes(date) ? GovAccessDocumentRole.Agenda : GovAccessDocumentRole.Other;
  addDocuments(reading, linksOf($, cell(Column.Agenda)), pageUrl, agendaRole, Column.Agenda);
  for (const [column, role] of COLUMN_ROLES) {
    addDocuments(reading, linksOf($, cell(column)), pageUrl, () => role, column);
  }
  const clips = linksOf($, cell(Column.Video)).filter((link) => {
    const isClip = parseGranicusMediaUrl(link.href).kind === "player-landing";
    if (!isClip) passedOver.push({ href: link.href, text: link.text });
    return isClip;
  });
  const key =
    reading.documents.find((d) => d.role === GovAccessDocumentRole.Agenda) ??
    reading.documents.find((d) => d.role === GovAccessDocumentRole.Notice);
  if (key === undefined) {
    throw new Error(
      `GOVACCESS_YEAR_ROW_MALFORMED: ${pageUrl} row of ${date} links neither an agenda nor a notice to key its meeting by`,
    );
  }
  return Object.freeze({
    key,
    date,
    session: textOrNull(cell(Column.Session)),
    keyItems: textOrNull(cell(Column.KeyItems)),
    documents: Object.freeze(reading.documents),
    recordingUrl: clips.length === 0 ? null : requireIndex(clips, 0, `${pageUrl} ${date} clips`).href,
  });
}

export function parseGovAccessYearTable(html: string, pageUrl: string): GovAccessYearTable {
  const $ = loadHtml(html);
  const table = findTable($, pageUrl);
  const passedOver: GovAccessPassedOver[] = [];
  const meetings = table.rows.map((row) => readRow($, row, table, pageUrl, passedOver));
  return Object.freeze({ meetings: Object.freeze(meetings), passedOver: Object.freeze(passedOver) });
}
