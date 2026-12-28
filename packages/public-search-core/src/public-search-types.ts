import { parseSearchQuery } from "@councilalerts/search-query-parser";
import {
  isMember,
  requireNullableCalendarDate,
  requireUuid,
  trySync,
} from "@councilalerts/shared";
import type { DecodeErr, DecodeOk } from "@councilalerts/shared";
import { PublicSearchSort } from "@councilalerts/db";

export interface PublicSearchParams {
  readonly query: string;
  readonly offset: number;
  readonly limit: number;

  readonly meetingDateOverride: string | undefined;

  readonly docTypeOverride: string | undefined;

  readonly jurisdictionsOverride: readonly string[] | undefined;

  readonly bodyOverride: string | undefined;

  readonly sortOverride: PublicSearchSort | undefined;
}

export const MAX_SEARCH_LIMIT = 50;

export const DEFAULT_SEARCH_LIMIT = 20;

export const MAX_PAGE_LIMIT = 20;

export const DEFAULT_PAGE_LIMIT = 10;

export function decodePublicSearchParams(
  params: URLSearchParams,
): DecodeOk<PublicSearchParams> | DecodeErr {
  const query = (params.get("q") ?? "").trim();
  const meetingDateOverride = nonBlank(params.get("date"));
  const docTypeOverride = nonBlank(params.get("type"));
  const jurisdictionsOverride = decodeSlugList(params.get("jurisdiction"));
  const bodyOverride = nonBlank(params.get("body"));

  if (
    query.length === 0 &&
    meetingDateOverride === undefined &&
    docTypeOverride === undefined &&
    jurisdictionsOverride === undefined &&
    bodyOverride === undefined
  ) {
    return {
      ok: false,
      error:
        "query parameter 'q' is required unless a filter " +
        "(jurisdiction, body, type or date) is given",
    };
  }
  const effectiveDate = meetingDateOverride ?? parseSearchQuery(query).meetingDate;
  const date = trySync(() =>
    requireNullableCalendarDate(effectiveDate ?? null, "search date"));
  if (!date.ok) return date;
  if (date.value?.startsWith("0000-")) {
    return { ok: false, error: "search date must have a year from 0001 to 9999" };
  }
  const pagination = decodePublicPagination(params, DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT);
  if (!pagination.ok) return pagination;
  const { limit, offset } = pagination.value;
  const rawSort = nonBlank(params.get("sort"));
  if (rawSort !== undefined && !isMember(rawSort, PublicSearchSort)) {
    return { ok: false, error: "query parameter 'sort' must be 'relevance' or 'date'" };
  }
  return {
    ok: true,
    value: {
      query,
      offset,
      limit,
      meetingDateOverride,
      docTypeOverride,
      jurisdictionsOverride,
      bodyOverride,
      sortOverride: rawSort,
    },
  };
}

export function decodeSlugList(raw: string | null): readonly string[] | undefined {
  if (raw === null) return undefined;
  const slugs: string[] = [];
  for (const part of raw.split(",")) {
    const slug = part.trim();
    if (slug.length > 0 && !slugs.includes(slug)) slugs.push(slug);
  }
  return slugs.length === 0 ? undefined : slugs;
}

function nonBlank(raw: string | null): string | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export interface PublicDocumentPagesParams {
  readonly documentId: string;
  readonly offset: number;
  readonly limit: number;
}

export function decodePublicDocumentPagesParams(
  documentId: string,
  params: URLSearchParams,
): DecodeOk<PublicDocumentPagesParams> | DecodeErr {
  if (documentId.trim().length === 0) {
    return { ok: false, error: "document id is required" };
  }
  const id = trySync(() => requireUuid(documentId.trim(), "document id"));
  if (!id.ok) return id;
  const pagination = decodePublicPagination(params, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
  if (!pagination.ok) return pagination;
  const { limit, offset } = pagination.value;
  return { ok: true, value: { documentId: id.value, offset, limit } };
}

interface PublicPagination {
  readonly offset: number;
  readonly limit: number;
}

function decodePublicPagination(
  params: URLSearchParams,
  defaultLimit: number,
  maximumLimit: number,
): DecodeOk<PublicPagination> | DecodeErr {
  const rawLimit = params.get("limit");
  const rawOffset = params.get("offset");
  const limit = rawLimit === null ? defaultLimit : Number(rawLimit);
  const offset = rawOffset === null ? 0 : Number(rawOffset);
  if (!Number.isSafeInteger(limit) || rawLimit?.trim() === "") {
    return { ok: false, error: "query parameter 'limit' must be a safe integer" };
  }
  if (!Number.isSafeInteger(offset) || rawOffset?.trim() === "") {
    return { ok: false, error: "query parameter 'offset' must be a safe integer" };
  }
  if (offset > 2147483647) {
    return { ok: false, error: "query parameter 'offset' must not exceed 2147483647" };
  }
  return {
    ok: true,
    value: { limit: Math.min(Math.max(1, limit), maximumLimit), offset: Math.max(0, offset) },
  };
}
