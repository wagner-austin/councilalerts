import { z } from "zod";
import { MeetingType } from "@councilalerts/public-portal";
import type { PaginatedQueryResult } from "@councilalerts/shared";
import {
  MeetingLinkRole,
} from "./archive-types.js";
import type {
  Document,
  DocumentCategoryLink,
  DocumentPage,
  DocumentRedirect,
  MeetingLink,
  PublicPoolCatalogCounts,
  PublicPoolCategoryCount,
  PublicPoolDistinctCount,
  PublicPoolSearchResult,
  PublicSearchMatch,
} from "./archive-types.js";

export type ArchiveRawRow = Readonly<Record<string, unknown>>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const zUuid = z.string().regex(UUID_RE, "expected UUID");
const zPosInt = z.number().int().positive();
const zBigIntCount = z
  .union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)])
  .transform((v) => {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isSafeInteger(n) || n < 0) {
      throw new Error(`count out of safe integer range: ${String(v)}`);
    }
    return n;
  });

const zNullableDateColumn = z
  .union([z.null(), z.undefined(), z.date(), z.string()])
  .transform((value): string | null => {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) throw new Error("invalid Date column");
      return value.toISOString().slice(0, 10);
    }
    const parsed = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`invalid YYYY-MM-DD date: ${value}`);
    }
    return parsed.toISOString().slice(0, 10);
  });

const zTimestamp = z
  .union([z.date(), z.string()])
  .transform((value): Date => {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) throw new Error("invalid timestamp");
    return d;
  });

const zJsonbObject = z
  .union([z.string(), z.record(z.string(), z.unknown())])
  .transform((value): Readonly<Record<string, unknown>> => {
    if (typeof value === "string") {
      const parsed: unknown = JSON.parse(value);
      return z.record(z.string(), z.unknown()).parse(parsed);
    }
    return value;
  });

const zAgendaItem = z.object({
  id: zPosInt,
  number: z
    .string()
    .min(1, 'agendaItem.number must be null when the agenda prints no number, not ""')
    .nullable(),
  title: z.string(),
});

const zMeetingLink: z.ZodType<MeetingLink> = z
  .object({
    meetingId: zPosInt,
    date: z.string().regex(ISO_DATE),
    meetingType: z.enum(MeetingType),
    meetingName: z.string(),
    jurisdiction: z.string(),
    body: z.string(),
    agendaUrl: z.string().nullable(),
    videoUrl: z.string().nullable(),
    role: z.enum(MeetingLinkRole),
    agendaItem: zAgendaItem.nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.role === MeetingLinkRole.Attachment && val.agendaItem === null) {
      ctx.addIssue({
        code: "custom",
        message: "agendaItem must name the item an attachment is filed under",
      });
    }
    if (val.role !== MeetingLinkRole.Attachment && val.agendaItem !== null) {
      ctx.addIssue({
        code: "custom",
        message: `agendaItem must be null for a ${val.role} link`,
      });
    }
  });

const zSearchRow = z.object({
  title: z.string(),
  document_id: zUuid,
  page_number: z.number(),
  snippet: z.string(),
  rank: z.number(),
  category: z.string(),
  source: z.string(),
  first_page_timestamp: z.string().nullable().optional(),
  deep_link_seconds: z.number().nullable().optional(),
  meeting_date: zNullableDateColumn,
  meeting_links: z.array(zMeetingLink),
  home_meeting_id: zPosInt.nullable(),
  matching_pages: z.array(zPosInt),
  matching_page_count: zBigIntCount,
  group_match_count: zBigIntCount,
});

const zDocumentRow = z.object({
  id: zUuid,
  tenant_id: zUuid,
  title: z.string(),
  source: z.string(),
  page_count: z.number(),
  format: z.string(),
  category: z.string(),
  metadata: zJsonbObject,
  content_hash: z.string(),
  created_at: zTimestamp,
  meeting_date: zNullableDateColumn,
});

const zDocumentPageRow = z.object({
  id: zUuid,
  document_id: zUuid,
  page_number: z.number(),
  content: z.string(),
});

const zCategoryLinkRow = z.object({
  document_id: zUuid,
  category: z.string(),
});

const zRedirectRow = z.object({
  id: z.string(),
  canonical_id: z.string().nullable().optional(),
  deleted_at: z.unknown(),
  reason: z.string(),
});

const zCatalogCategoryRow = z.object({
  category: z.string(),
  documents: z.number(),
  oldest_meeting_date: z.string(),
  newest_meeting_date: z.string(),
  last_ingested_at: z.string(),
});

const zCatalogDistinctRow = z.object({
  jurisdiction: z.string().nullable(),
  body: z.string().nullable(),
  documents: z.number(),
});

const DISTINCT_LEVELS: ReadonlySet<string> = new Set([
  "body",
  "jurisdiction",
  "all",
]);

function extractWindowCount(rows: readonly ArchiveRawRow[], column: string): number {
  const first = rows[0];
  if (first === undefined) return 0;
  return zBigIntCount.parse(first[column]);
}

function parseHmsSeconds(text: string): number | null {
  if (text.length === 0) return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (match === null) return null;
  const first = Number.parseInt(match[1] ?? "", 10);
  const second = Number.parseInt(match[2] ?? "", 10);
  if (match[3] !== undefined) {
    const third = Number.parseInt(match[3], 10);
    return first * 3600 + second * 60 + third;
  }
  return first * 60 + second;
}

function decodeArchiveSearchMatch(row: ArchiveRawRow): PublicSearchMatch {
  const parsed = zSearchRow.parse(row);
  if (parsed.home_meeting_id === null && parsed.meeting_links.length > 0) {
    throw new Error(
      `search.home_meeting_id is null for a hit linked to ${String(parsed.meeting_links.length)} meeting(s)`,
    );
  }
  if (
    parsed.home_meeting_id !== null &&
    !parsed.meeting_links.some((link) => link.meetingId === parsed.home_meeting_id)
  ) {
    throw new Error(
      `search.home_meeting_id ${String(parsed.home_meeting_id)} is not one of the hit's meeting links`,
    );
  }
  if (parsed.matching_pages.length > parsed.matching_page_count) {
    throw new Error(
      `search.matching_pages lists ${String(parsed.matching_pages.length)} pages of ${String(parsed.matching_page_count)} matching`,
    );
  }
  if (parsed.group_match_count === 0) {
    throw new Error(
      "search.group_match_count must count at least the match it is on, got 0",
    );
  }
  const firstPageTimestamp = parsed.first_page_timestamp ?? "";
  return {
    title: parsed.title,
    documentId: parsed.document_id,
    pageNumber: parsed.page_number,
    snippet: parsed.snippet,
    rank: parsed.rank,
    category: parsed.category,
    source: parsed.source,
    firstPageTimestamp,
    deepLinkSeconds:
      parsed.deep_link_seconds ?? parseHmsSeconds(firstPageTimestamp),
    meetingDate: parsed.meeting_date,
    meetingLinks: parsed.meeting_links,
    homeMeetingId: parsed.home_meeting_id,
    groupMatchCount: parsed.group_match_count,
    matchingPages: parsed.matching_pages,
    matchingPageCount: parsed.matching_page_count,
  };
}

export function decodeArchiveSearchResult(
  rows: readonly ArchiveRawRow[],
): PublicPoolSearchResult {
  const capped = rows[0]?.["matching_documents_capped"] === true;
  return {
    rows: rows.map(decodeArchiveSearchMatch),
    total: extractWindowCount(rows, "total_count"),
    totalGroups: extractWindowCount(rows, "total_groups"),
    matchingDocuments: extractWindowCount(rows, "matching_documents"),
    matchingJurisdictions: extractWindowCount(rows, "matching_jurisdictions"),
    ...(capped ? { matchingDocumentsCapped: true } : {}),
  };
}

export function decodeArchiveCatalogCounts(
  rows: readonly ArchiveRawRow[],
): PublicPoolCatalogCounts {
  const categories: PublicPoolCategoryCount[] = [];
  const distinct: PublicPoolDistinctCount[] = [];
  for (const row of rows) {
    const level = z.string().parse(row["level"]);
    if (level === "category") {
      const cat = zCatalogCategoryRow.parse(row);
      categories.push({
        category: cat.category,
        documents: cat.documents,
        oldestMeetingDate: cat.oldest_meeting_date,
        newestMeetingDate: cat.newest_meeting_date,
        lastIngestedAt: cat.last_ingested_at,
      });
    } else if (DISTINCT_LEVELS.has(level)) {
      const dist = zCatalogDistinctRow.parse(row);
      if (dist.jurisdiction === null && dist.body !== null) {
        throw new Error(
          `catalog.body '${dist.body}' is named without a jurisdiction; no rollup level produces that`,
        );
      }
      distinct.push({
        jurisdiction: dist.jurisdiction,
        body: dist.body,
        documents: dist.documents,
      });
    } else {
      throw new Error(
        `catalog.level '${level}' is not one the catalog function defines ` +
          "(category, body, jurisdiction, all)",
      );
    }
  }
  return { categories, distinct };
}

export function decodeArchiveCategoryLinks(
  rows: readonly ArchiveRawRow[],
): readonly DocumentCategoryLink[] {
  return rows.map((row) => {
    const parsed = zCategoryLinkRow.parse(row);
    return { documentId: parsed.document_id, category: parsed.category };
  });
}

export function decodeArchiveDocumentPages(
  rows: readonly ArchiveRawRow[],
): PaginatedQueryResult<DocumentPage> {
  return {
    rows: rows.map((row) => {
      const parsed = zDocumentPageRow.parse(row);
      return {
        id: parsed.id,
        documentId: parsed.document_id,
        pageNumber: parsed.page_number,
        content: parsed.content,
      };
    }),
    total: extractWindowCount(rows, "total_count"),
  };
}

export function decodeArchiveDocument(
  row: ArchiveRawRow | undefined,
): Document | undefined {
  if (row === undefined) return undefined;
  const parsed = zDocumentRow.parse(row);
  return {
    id: parsed.id,
    tenantId: parsed.tenant_id,
    title: parsed.title,
    source: parsed.source,
    pageCount: parsed.page_count,
    format: parsed.format,
    category: parsed.category,
    metadata: parsed.metadata,
    contentHash: parsed.content_hash,
    createdAt: parsed.created_at,
    meetingDate: parsed.meeting_date,
  };
}

export function decodeArchiveDocumentRedirect(
  row: ArchiveRawRow | undefined,
): DocumentRedirect | undefined {
  if (row === undefined) return undefined;
  const parsed = zRedirectRow.parse(row);
  return {
    documentId: parsed.id,
    canonicalId: parsed.canonical_id ?? undefined,
    deletedAt: String(parsed.deleted_at),
    reason: parsed.reason,
  };
}

export function decodeArchiveWordsAllDropped(
  row: ArchiveRawRow | undefined,
): boolean {
  return z.boolean().parse(row?.["dropped"]);
}
