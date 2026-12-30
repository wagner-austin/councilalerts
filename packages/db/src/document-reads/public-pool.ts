import {
  extractTotalCount,
  extractWindowCount,
  requireBoolean,
} from "@councilalerts/shared";
import type {
  PaginatedQueryResult,
} from "@councilalerts/shared";
import type {
  DbClient,
  QueryResult,
} from "../_test_hooks.js";
import {
  decodePublicSearchMatch,
} from "../types/public-search-group.js";
import type {
  PublicSearchMatch,
} from "../types/public-search-group.js";
import {
  toPublicSearchMatchRow,
} from "./rows.js";
import {
  withLocalSetting,
  withStatementTimeout,
} from "../statement-timeout.js";

export const PUBLIC_POOL_HNSW_EF_SEARCH = 200;

export enum PublicSearchSort {

  Relevance = "relevance",

  Date = "date",
}

export interface SearchDocumentsPublicPoolParams {
  readonly tenantId: string;
  readonly tsquery: string;
  readonly queryEmbedding: string | undefined;
  readonly limit: number;
  readonly offset: number;

  readonly meetingDate: string | undefined;

  readonly categoryPattern: string | undefined;

  readonly jurisdictions: readonly string[] | undefined;

  readonly bodyPattern: string | undefined;

  readonly allowedCategories: readonly string[];

  readonly floorDate: string;

  readonly sort: PublicSearchSort;

  readonly statementTimeoutMs: number;
}

export interface PublicPoolSearchResult extends PaginatedQueryResult<PublicSearchMatch> {
  readonly totalGroups: number;
  readonly matchingDocuments: number;
  readonly matchingJurisdictions: number;
  readonly matchingDocumentsCapped?: boolean;
}

export async function searchDocumentsPublicPool(
  client: DbClient,
  params: SearchDocumentsPublicPoolParams,
): Promise<PublicPoolSearchResult> {
  const embeddingParam = params.queryEmbedding !== undefined
    ? params.queryEmbedding
    : null;
  const meetingDateParam = params.meetingDate !== undefined
    ? params.meetingDate
    : null;
  const categoryPatternParam = params.categoryPattern !== undefined
    ? params.categoryPattern
    : null;
  const jurisdictionsParam = params.jurisdictions !== undefined
    ? [...params.jurisdictions]
    : null;
  const bodyPatternParam = params.bodyPattern !== undefined
    ? params.bodyPattern
    : null;
  const runSearch = (): Promise<QueryResult> =>
    client.query(
      `SELECT * FROM public_pool_search($1::uuid, $2, $3::vector(384), $4, $5, $6::date, $7, $8::text[], $9, $10::text[], $11::date, $12)`,
      [
        params.tenantId,
        params.tsquery,
        embeddingParam,
        params.limit,
        params.offset,
        meetingDateParam,
        categoryPatternParam,
        jurisdictionsParam,
        bodyPatternParam,
        [...params.allowedCategories],
        params.floorDate,
        params.sort,
      ],
    );
  const result = await withStatementTimeout(client, params.statementTimeoutMs, async () => {
    if (embeddingParam === null) {
      return await runSearch();
    }
    return await withLocalSetting(
      client,
      "hnsw.ef_search",
      String(PUBLIC_POOL_HNSW_EF_SEARCH),
      runSearch,
    );
  });
  return {
    rows: result.rows.map((row) => decodePublicSearchMatch(toPublicSearchMatchRow(row))),
    total: extractTotalCount(result.rows),
    totalGroups: extractWindowCount(result.rows, "total_groups"),
    matchingDocuments: extractWindowCount(result.rows, "matching_documents"),
    matchingJurisdictions: extractWindowCount(result.rows, "matching_jurisdictions"),
  };
}

export async function searchQueryWordsAllDropped(
  client: DbClient,
  tsquery: string,
): Promise<boolean> {
  const result = await client.query(
    "SELECT public_search_words_all_dropped($1) AS dropped",
    [tsquery],
  );
  return requireBoolean(result.rows[0]?.["dropped"], "public_search_words_all_dropped");
}
