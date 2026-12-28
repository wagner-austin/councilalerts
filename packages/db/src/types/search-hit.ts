import { requireNumber, requireString, requireUuid } from "@councilalerts/shared";

import { decodeNullableDateColumn } from "./_shared.js";
import { decodeMeetingLinks } from "./meeting-link.js";
import type { MeetingLink } from "./meeting-link.js";

export interface RawSearchHitRow {
  readonly title: unknown;
  readonly document_id: unknown;
  readonly page_number: unknown;
  readonly snippet: unknown;
  readonly rank: unknown;
  readonly category: unknown;
  readonly source: unknown;

  readonly first_page_timestamp: unknown;

  readonly deep_link_seconds: unknown;

  readonly meeting_date: unknown;

  readonly meeting_links: unknown;
}

export interface SearchHit {
  readonly title: string;
  readonly documentId: string;
  readonly pageNumber: number;
  readonly snippet: string;
  readonly rank: number;
  readonly category: string;
  readonly source: string;
  readonly firstPageTimestamp: string;

  readonly deepLinkSeconds: number | null;

  readonly meetingDate: string | null;

  readonly meetingLinks: readonly MeetingLink[];
}

export function decodeSearchHit(row: RawSearchHitRow): SearchHit {

  const fpt = row.first_page_timestamp;
  const dls = row.deep_link_seconds;
  return {
    title: requireString(row.title, "search.title"),
    documentId: requireUuid(row.document_id, "search.document_id"),
    pageNumber: requireNumber(row.page_number, "search.page_number"),
    snippet: requireString(row.snippet, "search.snippet"),
    rank: requireNumber(row.rank, "search.rank"),
    category: requireString(row.category, "search.category"),
    source: requireString(row.source, "search.source"),
    firstPageTimestamp:
      fpt === null || fpt === undefined
        ? ""
        : requireString(fpt, "search.first_page_timestamp"),
    deepLinkSeconds:
      dls === null || dls === undefined
        ? null
        : requireNumber(dls, "search.deep_link_seconds"),
    meetingDate: decodeNullableDateColumn(
      row.meeting_date,
      "search.meeting_date",
    ),
    meetingLinks: decodeMeetingLinks(row.meeting_links, "search.meeting_links"),
  };
}
