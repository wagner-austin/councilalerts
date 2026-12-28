import {
  requireString,
} from "@councilalerts/shared";
import type {
  DbClient,
} from "../_test_hooks.js";
import {
  decodeDocument,
} from "../types/document.js";
import type {
  Document,
} from "../types/document.js";
import {
  toDocumentRow,
} from "./rows.js";

interface GetDocumentByIdParams {
  readonly documentId: string;
}

export async function getDocumentById(
  client: DbClient,
  params: GetDocumentByIdParams,
): Promise<Document | undefined> {
  const result = await client.query(
    "SELECT * FROM documents WHERE id = $1::uuid",
    [params.documentId],
  );
  const firstRow = result.rows[0];
  if (firstRow === undefined) return undefined;
  return decodeDocument(toDocumentRow(firstRow));
}

interface GetDocumentRedirectParams {
  readonly documentId: string;
}

export interface DocumentRedirect {
  readonly documentId: string;
  readonly canonicalId: string | undefined;
  readonly deletedAt: string;
  readonly reason: string;
}

export async function getDocumentRedirect(
  client: DbClient,
  params: GetDocumentRedirectParams,
): Promise<DocumentRedirect | undefined> {
  const result = await client.query(
    "SELECT id, document_resolve_id(id) AS canonical_id, " +
      "deleted_at, reason FROM document_tombstones WHERE id = $1::uuid",
    [params.documentId],
  );
  const firstRow = result.rows[0];
  if (firstRow === undefined) return undefined;
  const canonical = firstRow["canonical_id"];
  return {
    documentId: requireString(firstRow["id"], "document_tombstones.id"),
    canonicalId:
      canonical === null || canonical === undefined
        ? undefined
        : requireString(canonical, "document_tombstones.canonical_id"),
    deletedAt: requireString(
      String(firstRow["deleted_at"]),
      "document_tombstones.deleted_at",
    ),
    reason: requireString(firstRow["reason"], "document_tombstones.reason"),
  };
}

