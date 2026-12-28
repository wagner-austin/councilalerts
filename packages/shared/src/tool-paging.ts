import { z } from "zod";
import type { CursorPaginationMetadata, PaginationMetadata } from "./pagination.js";

export const LIST_LIMIT_MAX = 200;

export const DOCUMENT_CHUNK_MAX_CHARS = 60_000;

const SHARED_PAGING_SCHEMAS = new WeakSet<object>();

export interface ListPageFields {
  readonly offset: z.ZodDefault<z.ZodNumber>;
  readonly limit: z.ZodDefault<z.ZodNumber>;
}

export interface CursorPageFields {
  readonly cursor: z.ZodOptional<z.ZodString>;
  readonly limit: z.ZodDefault<z.ZodNumber>;
}

export interface DocumentChunkFields {
  readonly offset: z.ZodDefault<z.ZodNumber>;
  readonly maxChars: z.ZodDefault<z.ZodNumber>;
}

export interface RankedLimitField {
  readonly limit: z.ZodDefault<z.ZodNumber>;
}

export interface ListPageOptions {

  readonly defaultLimit: number;

  readonly rows: string;

  readonly maxLimit?: number;

  readonly countOnly?: boolean;
}

export interface DocumentChunkOptions {

  readonly defaultMaxChars: number;

  readonly document: string;
}

function requireDefaultInRange(value: number, max: number, field: string): void {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(
      `TOOL_PAGING_DEFAULT_OUT_OF_RANGE: ${field} default must be an integer from 1 to ${String(max)}, got ${String(value)}`,
    );
  }
}

function listLimitCap(options: ListPageOptions): number {
  if (options.maxLimit === undefined) {
    return LIST_LIMIT_MAX;
  }
  const cap = options.maxLimit;
  if (!Number.isInteger(cap) || cap < 1 || cap > LIST_LIMIT_MAX) {
    throw new Error(
      `TOOL_PAGING_CAP_OUT_OF_RANGE: maxLimit must be an integer from 1 to ${String(LIST_LIMIT_MAX)}, got ${String(cap)}`,
    );
  }
  return cap;
}

function boundedCount(
  defaultValue: number,
  max: number,
  description: string,
  min: 0 | 1 = 1,
): z.ZodDefault<z.ZodNumber> {
  const field = z.number().int().min(min).max(max).default(defaultValue).describe(description);
  SHARED_PAGING_SCHEMAS.add(field);
  return field;
}

function zeroOffset(description: string): z.ZodDefault<z.ZodNumber> {
  const field = z.number().int().min(0).default(0).describe(description);
  SHARED_PAGING_SCHEMAS.add(field);
  return field;
}

function listPageDescriptions(
  options: ListPageOptions,
  cap: number,
): { readonly offset: string; readonly limit: string; readonly minLimit: 0 | 1 } {
  const counts = options.countOnly === true;
  return {
    offset: `Offset of the first of the ${options.rows} (0-based; default 0).`,
    limit:
      `Most ${options.rows} per page (default ${String(options.defaultLimit)}, at most ${String(cap)}` +
      (counts
        ? "; 0 returns none of them, only how many there are and the offset that reads them)."
        : ")."),
    minLimit: counts ? 0 : 1,
  };
}

export function listPageFields(options: ListPageOptions): ListPageFields {
  const cap = listLimitCap(options);
  requireDefaultInRange(options.defaultLimit, cap, "limit");
  const desc = listPageDescriptions(options, cap);
  return {
    offset: zeroOffset(desc.offset),
    limit: boundedCount(options.defaultLimit, cap, desc.limit, desc.minLimit),
  };
}

export interface JsonSchemaIntegerProperty {
  readonly type: "integer";
  readonly minimum: number;
  readonly maximum?: number;
  readonly description: string;
}

export interface ListPageJsonSchemaProperties {
  readonly offset: JsonSchemaIntegerProperty;
  readonly limit: JsonSchemaIntegerProperty;
}

export function listPageJsonSchemaProperties(
  options: ListPageOptions,
): ListPageJsonSchemaProperties {
  const cap = listLimitCap(options);
  requireDefaultInRange(options.defaultLimit, cap, "limit");
  const desc = listPageDescriptions(options, cap);
  return {
    offset: {
      type: "integer",
      minimum: 0,
      description: desc.offset,
    },
    limit: {
      type: "integer",
      minimum: desc.minLimit,
      maximum: cap,
      description: desc.limit,
    },
  };
}

export function cursorPageFields(options: ListPageOptions): CursorPageFields {
  const cap = listLimitCap(options);
  requireDefaultInRange(options.defaultLimit, cap, "limit");
  const cursor = z
    .string()
    .min(1)
    .optional()
    .describe(
      `The previous page's nextCursor, to continue reading the ${options.rows}; omit for the first page.`,
    );
  SHARED_PAGING_SCHEMAS.add(cursor);
  return {
    cursor,
    limit: boundedCount(
      options.defaultLimit,
      cap,
      `Most ${options.rows} per page (default ${String(options.defaultLimit)}, at most ${String(cap)}).`,
    ),
  };
}

export function documentChunkFields(options: DocumentChunkOptions): DocumentChunkFields {
  requireDefaultInRange(options.defaultMaxChars, DOCUMENT_CHUNK_MAX_CHARS, "maxChars");
  return {
    offset: zeroOffset(
      `Character offset into ${options.document} to start reading at (0-based; default 0).`,
    ),
    maxChars: boundedCount(
      options.defaultMaxChars,
      DOCUMENT_CHUNK_MAX_CHARS,
      `Most characters of ${options.document} per call (default ${String(options.defaultMaxChars)}, at most ${String(DOCUMENT_CHUNK_MAX_CHARS)}).`,
    ),
  };
}

export function rankedLimitField(options: ListPageOptions): RankedLimitField {
  const cap = listLimitCap(options);
  requireDefaultInRange(options.defaultLimit, cap, "limit");
  return {
    limit: boundedCount(
      options.defaultLimit,
      cap,
      `Most ${options.rows} to answer, best-ranked first (default ${String(options.defaultLimit)}, at most ${String(cap)}); the source ranks and does not page, so there is no offset.`,
    ),
  };
}

export enum PagingShape {

  OffsetLimit = "offset-limit",

  CursorLimit = "cursor-limit",

  DocumentChunk = "document-chunk",

  RankedLimit = "ranked-limit",

  None = "none",
}

export const PAGING_FIELD_NAMES: readonly string[] = Object.freeze([
  "offset",
  "limit",
  "cursor",
  "maxChars",
]);

export function declaredPaging(
  shape: Readonly<Record<string, unknown>>,
  context: string,
): PagingShape {
  const present: string[] = [];
  for (const name of PAGING_FIELD_NAMES) {
    const field = shape[name];
    if (field === undefined) continue;
    if (typeof field !== "object" || field === null || !SHARED_PAGING_SCHEMAS.has(field)) {
      throw new Error(
        `TOOL_PAGING_FIELD_NOT_SHARED: ${context} declares its own ${name} field; spread listPageFields, cursorPageFields, documentChunkFields or rankedLimitField from @councilalerts/shared instead`,
      );
    }
    present.push(name);
  }
  const joined = present.join("+");
  if (joined === "") return PagingShape.None;
  if (joined === "offset+limit") return PagingShape.OffsetLimit;
  if (joined === "limit+cursor") return PagingShape.CursorLimit;
  if (joined === "offset+maxChars") return PagingShape.DocumentChunk;
  if (joined === "limit") return PagingShape.RankedLimit;
  throw new Error(
    `TOOL_PAGING_FIELDS_INCOMPLETE: ${context} declares ${present.join(", ")}; a list carries offset+limit, cursor+limit or a ranked limit alone, a document offset+maxChars`,
  );
}

export const OFFSET_PAGE_RESULT_SCHEMA = z.strictObject({
  total: z.number().int().min(0),
  offset: z.number().int().min(0),
  limit: z.number().int().min(0),
  hasMore: z.boolean(),
  nextOffset: z.number().int().min(0).nullable(),
});

export function offsetPageResult(meta: PaginationMetadata): z.input<typeof OFFSET_PAGE_RESULT_SCHEMA> {
  return {
    total: meta.total,
    offset: meta.offset,
    limit: meta.limit,
    hasMore: meta.hasMore,
    nextOffset: meta.nextOffset ?? null,
  };
}

export const PAGE_CURSOR_SCHEMA = z.string().min(1);

export const CURSOR_PAGE_RESULT_SCHEMA = z.strictObject({
  cursor: PAGE_CURSOR_SCHEMA.nullable(),
  limit: z.number().int().min(0),
  hasMore: z.boolean(),
  nextCursor: PAGE_CURSOR_SCHEMA.nullable(),
});

export function cursorPageResult(meta: CursorPaginationMetadata): z.input<typeof CURSOR_PAGE_RESULT_SCHEMA> {
  return {
    cursor: meta.cursor ?? null,
    limit: meta.limit,
    hasMore: meta.hasMore,
    nextCursor: meta.nextCursor ?? null,
  };
}
