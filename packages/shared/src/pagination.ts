import { requireBigIntCount } from "./validation/index.js";

export interface PaginationMetadata {

  readonly total: number;

  readonly offset: number;

  readonly limit: number;

  readonly hasMore: boolean;

  readonly nextOffset: number | undefined;
}

export interface PaginatedSlice<T> extends PaginationMetadata {
  readonly slice: readonly T[];
}

export interface PaginatedTextSlice extends PaginationMetadata {
  readonly chunk: string;
}

export interface CursorPaginationMetadata {

  readonly cursor: string | undefined;

  readonly limit: number;

  readonly hasMore: boolean;

  readonly nextCursor: string | undefined;
}

function requireValidBounds(offset: number, limit: number, least: 0 | 1 = 1): void {
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error(
      `pagination: offset must be a non-negative integer (got ${String(offset)})`,
    );
  }
  if (!Number.isInteger(limit) || limit < least) {
    throw new Error(
      `pagination: limit must be a ${least === 0 ? "non-negative" : "positive"} integer (got ${String(limit)})`,
    );
  }
}

function computeMetadata(
  total: number,
  offset: number,
  limit: number,
): PaginationMetadata {
  const sliceSize = Math.max(0, Math.min(limit, total - offset));
  const end = offset + sliceSize;
  const hasMore = end < total;
  return {
    total,
    offset,
    limit,
    hasMore,
    nextOffset: hasMore ? end : undefined,
  };
}

export function paginateArray<T>(
  items: readonly T[],
  offset: number,
  limit: number,
): PaginatedSlice<T> {
  requireValidBounds(offset, limit);
  const total = items.length;
  const meta = computeMetadata(total, offset, limit);
  const slice = offset < total ? items.slice(offset, offset + limit) : [];
  return { ...meta, slice };
}

export interface PaginatedQueryResult<T> {
  readonly rows: readonly T[];
  readonly total: number;
}

export function extractTotalCount(
  rows: readonly Readonly<Record<string, unknown>>[],
): number {
  return extractWindowCount(rows, "total_count");
}

export function extractWindowCount(
  rows: readonly Readonly<Record<string, unknown>>[],
  column: string,
): number {
  const first = rows[0];
  if (first === undefined) {
    return 0;
  }
  return requireBigIntCount(first[column], column);
}

export function appendPaginationParams(
  params: unknown[],
  nextParamIdx: number,
  offset: number,
  limit: number,
): string {
  params.push(limit);
  params.push(offset);
  return ` LIMIT $${String(nextParamIdx)} OFFSET $${String(nextParamIdx + 1)}`;
}

export function buildPaginationMetadata(
  total: number,
  offset: number,
  limit: number,
  countOnly = false,
): PaginationMetadata {
  requireValidBounds(offset, limit, countOnly ? 0 : 1);
  if (!Number.isInteger(total) || total < 0) {
    throw new Error(
      `pagination: total must be a non-negative integer (got ${String(total)})`,
    );
  }
  return computeMetadata(total, offset, limit);
}

export function paginateText(
  text: string,
  offset: number,
  limit: number,
): PaginatedTextSlice {
  requireValidBounds(offset, limit);
  const total = text.length;
  const meta = computeMetadata(total, offset, limit);
  const chunk = offset < total ? text.slice(offset, offset + limit) : "";
  return { ...meta, chunk };
}

export function buildCursorPaginationMetadata(
  cursor: string | undefined,
  limit: number,
  nextCursor: string | undefined,
): CursorPaginationMetadata {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(
      `pagination: limit must be a positive integer (got ${String(limit)})`,
    );
  }
  const hasMore = typeof nextCursor === "string" && nextCursor.length > 0;
  return {
    cursor,
    limit,
    hasMore,
    nextCursor: hasMore ? nextCursor : undefined,
  };
}

export function pageNumberForOffset(
  offset: number,
  limit: number,
  source: string,
): number {
  requireValidBounds(offset, limit);
  if (offset % limit !== 0) {
    throw new Error(
      `PAGINATION_OFFSET_NOT_ALIGNED: ${source} pages by page number and size, so offset must be a multiple of limit; got offset=${String(offset)}, limit=${String(limit)}. Walk the footer's next offset, or ask for offset ${String(offset - (offset % limit))}.`,
    );
  }
  return offset / limit + 1;
}

export function encodeCursorPaginationFooter(
  meta: CursorPaginationMetadata,
  count: number,
  unit: string,
): string {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(
      `pagination: count must be a non-negative integer (got ${String(count)})`,
    );
  }
  if (meta.hasMore) {
    const next = meta.nextCursor;
    if (next === undefined) {
      throw new Error(
        "pagination: hasMore is true but nextCursor is undefined",
      );
    }
    return `[showing ${String(count)} ${unit}; next cursor: ${next}]`;
  }
  return `[showing ${String(count)} ${unit}]`;
}

export function encodePaginationFooter(
  meta: PaginationMetadata,
  unit: string,
): string {

  if (meta.limit === 0 && meta.hasMore) {
    return `[0 of ${String(meta.total)} ${unit} shown, as limit 0 asks; next offset: ${String(meta.offset)}]`;
  }
  const sliceSize = Math.max(0, Math.min(meta.limit, meta.total - meta.offset));

  if (sliceSize === 0 && meta.offset > 0) {
    return `[showing 0 of ${String(meta.total)} ${unit} at offset ${String(meta.offset)}]`;
  }
  if (meta.offset === 0 && !meta.hasMore) {
    return `[showing all ${String(meta.total)} ${unit}]`;
  }
  const start = meta.offset + 1;
  const end = meta.offset + sliceSize;
  if (meta.hasMore) {
    const next = meta.nextOffset;
    if (next === undefined) {
      throw new Error(
        "pagination: hasMore is true but nextOffset is undefined",
      );
    }
    return `[showing ${String(start)}-${String(end)} of ${String(meta.total)} ${unit}; next offset: ${String(next)}]`;
  }
  return `[showing ${String(start)}-${String(end)} of ${String(meta.total)} ${unit}]`;
}
