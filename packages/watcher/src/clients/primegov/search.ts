import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import {
  OPEN_DOWNLOAD_ACCESS,
  buildPrimeGovAttachedDocUrl,
  buildPrimeGovLegacyAttachmentUrl,
} from "@councilalerts/civic-sources";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import {
  htmlToVisibleLines,
  requireRecord,
  requireArrayOf,
  requireNumber,
  requireString,
  requireNullableString,
} from "@councilalerts/shared";
import { collapseWhitespace } from "../printed-text.js";

export enum PrimeGovSearchRowKind {

  Meeting = "Meeting",

  Item = "Item",

  Attachment = "Attachment",
}

export const PRIMEGOV_SEARCH_ATTACHMENT = 1;

export const PRIMEGOV_SEARCH_REPORT_DOCUMENT = 2;

export const PRIMEGOV_SEARCH_MEETING_DOCUMENT = 4;

const NIL_UUID = "00000000-0000-0000-0000-000000000000";

const DIGITS = /^\d+$/;

export interface PrimeGovSearchRow {

  readonly kind: PrimeGovSearchRowKind;

  readonly id: number;

  readonly meetingId: number;

  readonly title: string;

  readonly type: number;

  readonly ownerItemId: number | null;

  readonly itemUuid: string | null;
}

export interface PrimeGovUnlistedItem {

  readonly ownerItemId: number;

  readonly itemUuid: string | null;
}

export interface PrimeGovSearchItems {

  readonly items: readonly ParsedAgendaItem[];

  readonly unowned: readonly ParsedAttachment[];
}

function decodeKind(raw: unknown, field: string): PrimeGovSearchRowKind {
  const info = requireString(raw, field);
  const kind = Object.values(PrimeGovSearchRowKind).find((k) => k === info);
  if (kind === undefined) {
    throw new Error(`PRIMEGOV_SEARCH_MALFORMED: ${field} is "${info}", not Meeting, Item or Attachment`);
  }
  return kind;
}

function decodeOwnerItemId(raw: unknown, field: string): number | null {
  const value = requireNullableString(raw, field);
  if (value === null) {
    return null;
  }
  if (!DIGITS.test(value)) {
    throw new Error(`PRIMEGOV_SEARCH_MALFORMED: ${field} is "${value}", not a numeric id`);
  }
  return Number(value);
}

function decodeItemUuid(raw: unknown, field: string): string | null {
  const value = requireNullableString(raw, field);
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === "" || trimmed === NIL_UUID ? null : trimmed;
}

function decodeRow(raw: unknown, field: string): PrimeGovSearchRow {
  const record = requireRecord(raw, field);
  return {
    kind: decodeKind(record["info"], `${field}.info`),
    id: requireNumber(record["id"], `${field}.id`),
    meetingId: requireNumber(record["meetingId"], `${field}.meetingId`),
    title: requireString(record["title"], `${field}.title`),
    type: requireNumber(record["type"], `${field}.type`),
    ownerItemId: decodeOwnerItemId(record["systemItemId"], `${field}.systemItemId`),
    itemUuid: decodeItemUuid(record["systemItemUUId"], `${field}.systemItemUUId`),
  };
}

export function decodePrimeGovSearchRows(raw: unknown): readonly PrimeGovSearchRow[] {
  return requireArrayOf(raw, "PublicPortal/search", decodeRow);
}

export function decodePrimeGovItemTitle(raw: unknown): string {
  return htmlToVisibleLines(requireString(requireRecord(raw, "GetForPortalV1")["title"], "GetForPortalV1.title")).join("\n");
}

function meetingRows(
  rows: readonly PrimeGovSearchRow[],
  meetingId: number,
): { readonly items: readonly PrimeGovSearchRow[]; readonly files: readonly PrimeGovSearchRow[] } {
  const unique = new Map<string, PrimeGovSearchRow>();
  for (const row of rows) {
    const key = `${row.kind}:${String(row.type)}:${String(row.id)}`;
    if (row.meetingId === meetingId && !unique.has(key)) {
      unique.set(key, row);
    }
  }
  const kept = [...unique.values()];
  return {
    items: kept.filter((r) => r.kind === PrimeGovSearchRowKind.Item),
    files: kept.filter(
      (r) => r.kind === PrimeGovSearchRowKind.Attachment && r.type !== PRIMEGOV_SEARCH_MEETING_DOCUMENT,
    ),
  };
}

export function unlistedPrimeGovSearchItems(
  rows: readonly PrimeGovSearchRow[],
  meetingId: number,
): readonly PrimeGovUnlistedItem[] {
  const { items, files } = meetingRows(rows, meetingId);
  const listed = new Set(items.map((r) => r.id));
  const unlisted = new Map<number, PrimeGovUnlistedItem>();
  for (const file of files) {
    const owner = requireOwner(file);
    if (!listed.has(owner) && !unlisted.has(owner)) {
      unlisted.set(owner, { ownerItemId: owner, itemUuid: file.itemUuid });
    }
  }
  return Object.freeze([...unlisted.values()].sort((a, b) => a.ownerItemId - b.ownerItemId));
}

function requireOwner(file: PrimeGovSearchRow): number {
  if (file.ownerItemId === null) {
    throw new Error(
      `PRIMEGOV_SEARCH_MALFORMED: attachment ${String(file.id)} of meeting ` +
        `${String(file.meetingId)} (type ${String(file.type)}) names no item`,
    );
  }
  return file.ownerItemId;
}

function projectFile(
  file: PrimeGovSearchRow,
  base: string,
  classifyFile: PlatformPolicy["attachment"],
): ParsedAttachment {
  const title = file.title.trim();
  const at = (url: string): ParsedAttachment =>
    classifyFile({ url, classificationUrl: url, title, pages: null, downloadAccess: OPEN_DOWNLOAD_ACCESS });
  if (file.type === PRIMEGOV_SEARCH_ATTACHMENT) {
    return at(buildPrimeGovLegacyAttachmentUrl(base, file.id));
  }
  if (file.type === PRIMEGOV_SEARCH_REPORT_DOCUMENT) {
    return at(buildPrimeGovAttachedDocUrl(base, file.id));
  }
  throw new Error(
    `PRIMEGOV_SEARCH_MALFORMED: attachment ${String(file.id)} of meeting ${String(file.meetingId)} ` +
      `has type ${String(file.type)}, not 1 (attachment), 2 (report) or 4 (meeting document)`,
  );
}

export function searchTextLines(text: string): readonly string[] {
  return text
    .split(/\r?\n/)
    .map(collapseWhitespace)
    .filter((line) => line !== "");
}

export function projectPrimeGovSearchItems(
  rows: readonly PrimeGovSearchRow[],
  meetingId: number,
  unlistedTitles: ReadonlyMap<number, string>,
  base: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): PrimeGovSearchItems {
  const { items, files } = meetingRows(rows, meetingId);
  const texts = new Map<number, string>(items.map((r) => [r.id, r.title]));
  const unreadable = new Set<number>();
  for (const { ownerItemId, itemUuid } of unlistedPrimeGovSearchItems(rows, meetingId)) {
    if (itemUuid === null) {
      unreadable.add(ownerItemId);
      continue;
    }
    const text = unlistedTitles.get(ownerItemId);
    if (text === undefined) {
      throw new Error(
        `PRIMEGOV_SEARCH_UNRESOLVED: item ${String(ownerItemId)} of meeting ${String(meetingId)} ` +
          `has files but no row, and no title was read for it`,
      );
    }
    texts.set(ownerItemId, text);
  }
  const projected = [...texts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([id, text]): ParsedAgendaItem => {
      const [title, ...rest] = searchTextLines(text);
      return {
        number: "",
        title: title ?? "",
        section: null,
        action: null,
        description: rest.length > 0 ? rest.join(" ") : null,
        attachments: files.filter((f) => requireOwner(f) === id).map((f) => projectFile(f, base, classifyFile)),
      };
    });
  return Object.freeze({
    items: Object.freeze(projected),
    unowned: Object.freeze(files.filter((f) => unreadable.has(requireOwner(f))).map((f) => projectFile(f, base, classifyFile))),
  });
}
