import {
  requireString,
  requireUuid,
} from "@councilalerts/shared";
import type {
  DbClient,
} from "../_test_hooks.js";

interface ListCategoryLinksForDocumentsParams {

  readonly documentIds: readonly string[];
}

export interface DocumentCategoryLink {
  readonly documentId: string;

  readonly category: string;
}

export function decodeDocumentCategoryLink(
  row: Readonly<Record<string, unknown>>,
): DocumentCategoryLink {
  return {
    documentId: requireUuid(
      row["document_id"],
      "document_category_links.document_id",
    ),
    category: requireString(
      row["category"],
      "document_category_links.category",
    ),
  };
}

export async function listCategoryLinksForDocuments(
  client: DbClient,
  params: ListCategoryLinksForDocumentsParams,
): Promise<readonly DocumentCategoryLink[]> {
  if (params.documentIds.length === 0) return [];
  const result = await client.query(
    `SELECT document_id, category
       FROM document_category_links
      WHERE document_id = ANY ($1::uuid[])
      ORDER BY document_id, category`,
    [[...params.documentIds]],
  );
  return result.rows.map(decodeDocumentCategoryLink);
}
