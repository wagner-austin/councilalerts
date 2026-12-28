import { requireNumber, sha256HexOfStrings } from "@councilalerts/shared";

import type {
  DbClient,
} from "../_test_hooks.js";
import type { DocumentPageInput } from "./dedup.js";

const POSTGRES_MAX_BIND_PARAMETERS = 65_535;

const PAGE_ROW_CASTS: readonly string[] = ["::uuid", "::uuid", "", ""];

const PAGES_PER_STATEMENT = Math.floor(POSTGRES_MAX_BIND_PARAMETERS / PAGE_ROW_CASTS.length);

export interface InsertDocumentPagesParams {
  readonly tenantId: string;
  readonly documentId: string;
  readonly pages: readonly DocumentPageInput[];
}

export async function insertDocumentPages(
  client: DbClient,
  params: InsertDocumentPagesParams,
): Promise<number> {
  let inserted = 0;
  for (let start = 0; start < params.pages.length; start += PAGES_PER_STATEMENT) {
    const batch = params.pages.slice(start, start + PAGES_PER_STATEMENT);
    const tuples = batch.map((_page, index) => {
      const first = index * PAGE_ROW_CASTS.length + 1;
      const cells = PAGE_ROW_CASTS.map((cast, column) => `$${String(first + column)}${cast}`);
      return `(${cells.join(", ")})`;
    });
    const result = await client.query(
      `INSERT INTO document_pages (tenant_id, document_id, page_number, content) VALUES ${tuples.join(", ")}`,
      batch.flatMap((page) => [params.tenantId, params.documentId, page.pageNumber, page.content]),
    );
    inserted += result.rowCount ?? 0;
  }
  return inserted;
}

export const PAGE_WRITE_LOCK =
  "SELECT pg_advisory_xact_lock(hashtextextended('document_pages:' || $1, 0))";

const DELETE_UNREPRODUCED_PAGES = `DELETE FROM document_pages AS stored
  WHERE stored.document_id = $1::uuid
    AND stored.tenant_id = $2::uuid
    AND NOT EXISTS (
      SELECT 1 FROM unnest($3::int[], $4::text[]) AS incoming(page_number, digest)
       WHERE incoming.page_number = stored.page_number
         AND incoming.digest = encode(sha256(convert_to(stored.content, 'UTF8')), 'hex')
    )
  RETURNING stored.page_number`;

export interface PageStoreResult {

  readonly kept: number;

  readonly deleted: number;

  readonly inserted: number;
}

export async function storeDocumentPages(
  client: DbClient,
  params: InsertDocumentPagesParams,
): Promise<PageStoreResult> {
  await client.query(PAGE_WRITE_LOCK, [params.documentId]);
  const deleted = await client.query(DELETE_UNREPRODUCED_PAGES, [
    params.documentId,
    params.tenantId,
    params.pages.map((page) => page.pageNumber),
    params.pages.map((page) => sha256HexOfStrings([page.content])),
  ]);
  const stored = await client.query(
    `SELECT page_number FROM document_pages
      WHERE document_id = $1::uuid AND tenant_id = $2::uuid`,
    [params.documentId, params.tenantId],
  );
  const kept = new Set(
    stored.rows.map((row) => requireNumber(row["page_number"], "document_pages.page_number")),
  );
  const inserted = await insertDocumentPages(client, {
    tenantId: params.tenantId,
    documentId: params.documentId,
    pages: params.pages.filter((page) => !kept.has(page.pageNumber)),
  });
  return { kept: kept.size, deleted: deleted.rows.length, inserted };
}
