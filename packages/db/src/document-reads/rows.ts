import type {
  RawDocumentRow,
} from "../types/document.js";
import type {
  RawDocumentPageRow,
} from "../types/document-page.js";
import type {
  RawDocumentLinkRow,
} from "../types/document-link.js";
import type {
  RawSearchHitRow,
} from "../types/search-hit.js";
import type {
  RawPublicSearchMatchRow,
} from "../types/public-search-group.js";

export function toDocumentRow(row: Readonly<Record<string, unknown>>): RawDocumentRow {
  return {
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
  };
}

export function toDocumentPageRow(
  row: Readonly<Record<string, unknown>>,
): RawDocumentPageRow {
  return {
    id: row["id"],
    document_id: row["document_id"],
    page_number: row["page_number"],
    content: row["content"],
  };
}

export function toSearchHitRow(
  row: Readonly<Record<string, unknown>>,
): RawSearchHitRow {
  return {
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
  };
}

export function toPublicSearchMatchRow(
  row: Readonly<Record<string, unknown>>,
): RawPublicSearchMatchRow {
  return {
    ...toSearchHitRow(row),
    home_meeting_id: row["home_meeting_id"],
    group_match_count: row["group_match_count"],
    matching_pages: row["matching_pages"],
    matching_page_count: row["matching_page_count"],
  };
}

export function toDocumentLinkRow(
  row: Readonly<Record<string, unknown>>,
): RawDocumentLinkRow {
  return {
    id: row["id"],
    tenant_id: row["tenant_id"],
    source_id: row["source_id"],
    target_id: row["target_id"],
    link_type: row["link_type"],
    metadata: row["metadata"],
    created_at: row["created_at"],
  };
}

