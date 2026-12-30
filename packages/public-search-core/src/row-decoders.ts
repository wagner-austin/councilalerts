import {
  extractTotalCount,
  extractWindowCount,
  requireArrayOf,
  requireBigIntCount,
  requireBoolean,
  requireNumber,
  requirePositiveInteger,
  requireString,
  requireUuid,
} from "@councilalerts/shared";
import type { PaginatedQueryResult } from "@councilalerts/shared";
import {
  decodeDocument,
  decodeDocumentPage,
  decodeSearchHit,
} from "@councilalerts/db";
import type {
  Document,
  DocumentCategoryLink,
  DocumentPage,
  DocumentRedirect,
  PublicPoolCatalogCounts,
  PublicPoolCategoryCount,
  PublicPoolDistinctCount,
  PublicPoolSearchResult,
  PublicSearchMatch,
} from "@councilalerts/db";

export type ArchiveRawRow = Readonly<Record<string, unknown>>;

const CATEGORY_LEVEL = "category";

const DISTINCT_LEVELS: ReadonlySet<string> = new Set([
  "body",
  "jurisdiction",
  "all",
]);

function decodeArchiveSearchMatch(row: ArchiveRawRow): PublicSearchMatch {
  const hit = decodeSearchHit({
    title: row["title"],
    document_id: row["document_id"],
    page_number: row["page_number"],
    snippet: row["snippet"],
    rank: row["rank"],
    category: row["category"],
    source: row["source"],
    first_page_timestamp: row["first_page_timestamp"],
    deep_link_seconds: row["deep_link_seconds"],
    meeting_date: row["meeting_date"],
    meeting_links: row["meeting_links"],
  });
  const homeMeetingId =
    row["home_meeting_id"] === null
      ? null
      : requirePositiveInteger(row["home_meeting_id"], "search.home_meeting_id");
  if (homeMeetingId === null && hit.meetingLinks.length > 0) {
    throw new Error(
      `search.home_meeting_id is null for a hit linked to ${String(hit.meetingLinks.length)} meeting(s)`,
    );
  }
  if (
    homeMeetingId !== null &&
    !hit.meetingLinks.some((link) => link.meetingId === homeMeetingId)
  ) {
    throw new Error(
      `search.home_meeting_id ${String(homeMeetingId)} is not one of the hit's meeting links`,
    );
  }
  const matchingPages = requireArrayOf(
    row["matching_pages"],
    "search.matching_pages",
    requirePositiveInteger,
  );
  const matchingPageCount = requireBigIntCount(
    row["matching_page_count"],
    "search.matching_page_count",
  );
  if (matchingPages.length > matchingPageCount) {
    throw new Error(
      `search.matching_pages lists ${String(matchingPages.length)} pages of ${String(matchingPageCount)} matching`,
    );
  }
  const groupMatchCount = requireBigIntCount(
    row["group_match_count"],
    "search.group_match_count",
  );
  if (groupMatchCount === 0) {
    throw new Error(
      "search.group_match_count must count at least the match it is on, got 0",
    );
  }
  return {
    ...hit,
    homeMeetingId,
    groupMatchCount,
    matchingPages,
    matchingPageCount,
  };
}

export function decodeArchiveSearchResult(
  rows: readonly ArchiveRawRow[],
): PublicPoolSearchResult {
  const capped = rows[0]?.["matching_documents_capped"] === true;
  return {
    rows: rows.map(decodeArchiveSearchMatch),
    total: extractTotalCount(rows),
    totalGroups: extractWindowCount(rows, "total_groups"),
    matchingDocuments: extractWindowCount(rows, "matching_documents"),
    matchingJurisdictions: extractWindowCount(rows, "matching_jurisdictions"),
    ...(capped ? { matchingDocumentsCapped: true } : {}),
  };
}

function decodeNullableCatalogText(value: unknown, field: string): string | null {
  if (value === null) return null;
  return requireString(value, field);
}

export function decodeArchiveCatalogCounts(
  rows: readonly ArchiveRawRow[],
): PublicPoolCatalogCounts {
  const categories: PublicPoolCategoryCount[] = [];
  const distinct: PublicPoolDistinctCount[] = [];
  for (const row of rows) {
    const level = requireString(row["level"], "catalog.level");
    if (level === CATEGORY_LEVEL) {
      categories.push({
        category: requireString(row["category"], "catalog.category"),
        documents: requireNumber(row["documents"], "catalog.documents"),
        oldestMeetingDate: requireString(
          row["oldest_meeting_date"],
          "catalog.oldest_meeting_date",
        ),
        newestMeetingDate: requireString(
          row["newest_meeting_date"],
          "catalog.newest_meeting_date",
        ),
        lastIngestedAt: requireString(
          row["last_ingested_at"],
          "catalog.last_ingested_at",
        ),
      });
    } else if (DISTINCT_LEVELS.has(level)) {
      const jurisdiction = decodeNullableCatalogText(
        row["jurisdiction"],
        "catalog.jurisdiction",
      );
      const body = decodeNullableCatalogText(row["body"], "catalog.body");
      if (jurisdiction === null && body !== null) {
        throw new Error(
          `catalog.body '${body}' is named without a jurisdiction; no rollup level produces that`,
        );
      }
      distinct.push({
        jurisdiction,
        body,
        documents: requireNumber(row["documents"], "catalog.documents"),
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
  return rows.map((row) => ({
    documentId: requireUuid(
      row["document_id"],
      "document_category_links.document_id",
    ),
    category: requireString(row["category"], "document_category_links.category"),
  }));
}

export function decodeArchiveDocumentPages(
  rows: readonly ArchiveRawRow[],
): PaginatedQueryResult<DocumentPage> {
  return {
    rows: rows.map((row) =>
      decodeDocumentPage({
        id: row["id"],
        document_id: row["document_id"],
        page_number: row["page_number"],
        content: row["content"],
      }),
    ),
    total: extractTotalCount(rows),
  };
}

export function decodeArchiveDocument(
  row: ArchiveRawRow | undefined,
): Document | undefined {
  if (row === undefined) return undefined;
  return decodeDocument({
    id: row["id"],
    tenant_id: row["tenant_id"],
    title: row["title"],
    source: row["source"],
    page_count: row["page_count"],
    format: row["format"],
    category: row["category"],
    metadata: row["metadata"],
    content_hash: row["content_hash"],
    created_at: row["created_at"],
    meeting_date: row["meeting_date"],
  });
}

export function decodeArchiveDocumentRedirect(
  row: ArchiveRawRow | undefined,
): DocumentRedirect | undefined {
  if (row === undefined) return undefined;
  const canonical = row["canonical_id"];
  return {
    documentId: requireString(row["id"], "document_tombstones.id"),
    canonicalId:
      canonical === null || canonical === undefined
        ? undefined
        : requireString(canonical, "document_tombstones.canonical_id"),
    deletedAt: requireString(
      String(row["deleted_at"]),
      "document_tombstones.deleted_at",
    ),
    reason: requireString(row["reason"], "document_tombstones.reason"),
  };
}

export function decodeArchiveWordsAllDropped(
  row: ArchiveRawRow | undefined,
): boolean {
  return requireBoolean(row?.["dropped"], "public_search_words_all_dropped");
}
