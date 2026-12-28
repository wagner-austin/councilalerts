import type { Pool } from "pg";
import { PUBLIC_PORTAL_CATEGORY_SLUGS } from "@councilalerts/public-portal";
import {
  SCORECARD_FLOOR_DATE,
  decodeArchiveCatalogCounts,
  decodeArchiveCategoryLinks,
  decodeArchiveDocument,
  decodeArchiveDocumentPages,
  decodeArchiveDocumentRedirect,
  decodeArchiveSearchResult,
  decodeArchiveWordsAllDropped,
  formatErrorChain,
  throwPublicSearchFailure,
} from "@councilalerts/public-search-core";
import type {
  ArchiveRawRow,
  PublicSearchDeadline,
  PublicSearchReads,
} from "@councilalerts/public-search-core";

export const ARCHIVE_HNSW_EF_SEARCH = 200;

const PG_QUERY_CANCELED_CODE = "57014";

const PG_STATEMENT_TIMEOUT_MESSAGE = "canceling statement due to statement timeout";

export interface ArchiveQueryResult {
  readonly rows: readonly ArchiveRawRow[];
}

export interface ArchiveQueryClient {
  query(text: string, values?: readonly unknown[]): Promise<ArchiveQueryResult>;
  release(err?: Error | boolean): void;
}

export interface ArchiveQueryPool {
  connect(): Promise<ArchiveQueryClient>;
  query(text: string, values?: readonly unknown[]): Promise<ArchiveQueryResult>;
}

function isPgCanceledError(err: unknown): boolean {
  if (typeof err !== "object" || err === null || !("code" in err)) {
    return false;
  }
  const code: unknown = Reflect.get(err, "code");
  return code === PG_QUERY_CANCELED_CODE;
}

export function createArchiveReads<TPool extends ArchiveQueryPool = Pool>(
  getPool: () => TPool,
  embedQuery: (text: string) => Promise<string | undefined>,
  log: (...args: readonly unknown[]) => void,
): PublicSearchReads<TPool> {
  return {
    getPool,
    embedQuery,
    searchPublicPool: async (
      pool,
      tsquery,
      queryEmbedding,
      limit,
      offset,
      meetingDate,
      categoryPattern,
      jurisdictions,
      bodyPattern,
      allowedCategories,
      _floorDate,
      sort,
      deadline: PublicSearchDeadline,
    ): ReturnType<PublicSearchReads<TPool>["searchPublicPool"]> => {
      const client = await pool.connect();
      let began = false;
      try {
        await client.query("BEGIN");
        began = true;
        const timeoutMs = deadline.statementTimeoutMs();
        await client.query(
          "SELECT set_config('statement_timeout', $1, TRUE)",
          [`${String(timeoutMs)}ms`],
        );
        await client.query(`SET LOCAL hnsw.ef_search = ${String(ARCHIVE_HNSW_EF_SEARCH)}`);
        const result = await client.query(
          "SELECT * FROM archive_search($1, $2::halfvec(384), $3, $4, $5::date, $6, $7::text[], $8, $9::text[], $10)",
          [
            tsquery,
            queryEmbedding ?? null,
            limit,
            offset,
            meetingDate ?? null,
            categoryPattern ?? null,
            jurisdictions !== undefined ? [...jurisdictions] : null,
            bodyPattern ?? null,
            [...allowedCategories],
            sort,
          ],
        );
        await client.query("COMMIT");
        return decodeArchiveSearchResult(result.rows);
      } catch (err: unknown) {
        if (began) {
          try {
            await client.query("ROLLBACK");
          } catch (rollbackErr: unknown) {
            log("Archive search rollback error:", formatErrorChain(rollbackErr));
          }
        }
        const message = isPgCanceledError(err)
          ? PG_STATEMENT_TIMEOUT_MESSAGE
          : formatErrorChain(err);
        throwPublicSearchFailure(message, deadline.budgetMs);
      } finally {
        client.release();
      }
    },
    queryWordsAllDropped: async (
      pool,
      tsquery,
    ): ReturnType<PublicSearchReads<TPool>["queryWordsAllDropped"]> => {
      const result = await pool.query(
        "SELECT public_search_words_all_dropped($1) AS dropped",
        [tsquery],
      );
      return decodeArchiveWordsAllDropped(result.rows[0]);
    },
    catalogPublicPool: async (
      pool,
      allowedCategories,
      _floorDate,
    ): ReturnType<PublicSearchReads<TPool>["catalogPublicPool"]> => {
      if (allowedCategories.length === 0) {
        throw new Error(
          "catalogPublicPool: allowedCategories must be a non-empty allowlist",
        );
      }
      const result = await pool.query(
        "SELECT * FROM archive_catalog($1::text[])",
        [[...allowedCategories]],
      );
      return decodeArchiveCatalogCounts(result.rows);
    },
    listCategoryLinks: async (
      pool,
      documentIds,
    ): ReturnType<PublicSearchReads<TPool>["listCategoryLinks"]> => {
      if (documentIds.length === 0) return [];
      const result = await pool.query(
        `SELECT document_id, category
           FROM document_category_links
          WHERE document_id = ANY ($1::uuid[])
          ORDER BY document_id, category`,
        [[...documentIds]],
      );
      return decodeArchiveCategoryLinks(result.rows);
    },
    readDocumentPages: async (
      pool,
      documentId,
      offset,
      limit,
    ): ReturnType<PublicSearchReads<TPool>["readDocumentPages"]> => {
      const result = await pool.query(
        `SELECT id, document_id, page_number, content,
                COUNT(*) OVER () AS total_count
           FROM document_pages
          WHERE document_id = $1::uuid
          ORDER BY page_number
          LIMIT $2 OFFSET $3`,
        [documentId, limit, offset],
      );
      return decodeArchiveDocumentPages(result.rows);
    },
    getDocumentById: async (
      pool,
      documentId,
    ): ReturnType<PublicSearchReads<TPool>["getDocumentById"]> => {
      const result = await pool.query(
        `SELECT id, tenant_id, title, source, page_count, format, category,
                metadata, content_hash, created_at, meeting_date
           FROM documents
          WHERE id = $1::uuid
            AND category = ANY($2::text[])
            AND meeting_date >= $3::date
            AND document_minutes_label_verified(id, category)`,
        [documentId, [...PUBLIC_PORTAL_CATEGORY_SLUGS], SCORECARD_FLOOR_DATE],
      );
      return decodeArchiveDocument(result.rows[0]);
    },
    getDocumentRedirect: async (
      pool,
      documentId,
    ): ReturnType<PublicSearchReads<TPool>["getDocumentRedirect"]> => {
      const result = await pool.query(
        `SELECT id, document_resolve_id(id) AS canonical_id,
                deleted_at, reason
           FROM document_tombstones
          WHERE id = $1::uuid`,
        [documentId],
      );
      return decodeArchiveDocumentRedirect(result.rows[0]);
    },
    log,
  };
}
