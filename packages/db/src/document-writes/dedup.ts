import {
  sha256HexOfStrings,
} from "@councilalerts/shared";
import type {
  DbClient,
} from "../_test_hooks.js";
import {
  decodeDocument,
  encodeDocumentInsert,
} from "../types/document.js";
import type {
  Document,
} from "../types/document.js";
import { toDocumentRow } from "../document-reads/rows.js";
import { _requireFirstRow } from "./rows.js";

export interface DocumentInsertResult {
  readonly document: Document;
  readonly isNew: boolean;
}

export interface DocumentPageInput {
  readonly pageNumber: number;
  readonly content: string;
}

interface InsertDocumentParams {
  readonly tenantId: string;
  readonly title: string;
  readonly source: string;
  readonly format: string;
  readonly category: string;
  readonly metadata: Readonly<Record<string, unknown>>;

  readonly pages: readonly string[];

  readonly meetingDate: string | null;
}

function _liftIncomingMeetingDate(
  metadata: Readonly<Record<string, unknown>>,
  meetingDate: string | null,
): string | null {
  if (meetingDate !== null && meetingDate.length > 0) {
    return meetingDate;
  }
  const metadataMeetingDate = metadata["meetingDate"];
  if (typeof metadataMeetingDate === "string" && metadataMeetingDate.length > 0) {
    return metadataMeetingDate;
  }
  return null;
}

async function _linkCategoryIfDivergent(
  client: DbClient,
  documentId: string,
  existingCategory: string,
  category: string,
): Promise<void> {
  if (existingCategory !== category) {
    await client.query(
      `INSERT INTO document_category_links (document_id, category)
       VALUES ($1::uuid, $2)
       ON CONFLICT DO NOTHING`,
      [documentId, category],
    );
  }
}

async function _resolveExistingDocument(
  client: DbClient,
  existingDoc: Document,
  params: InsertDocumentParams,
): Promise<DocumentInsertResult> {
  await _linkCategoryIfDivergent(
    client,
    existingDoc.id,
    existingDoc.category,
    params.category,
  );
  const incomingMeetingDate = _liftIncomingMeetingDate(
    params.metadata,
    params.meetingDate,
  );
  if (existingDoc.meetingDate === null && incomingMeetingDate !== null) {

    await client.query(
      `UPDATE documents
          SET meeting_date = $1::date,
              metadata = metadata || jsonb_build_object('meetingDate', $1::text)
        WHERE id = $2::uuid
          AND meeting_date IS NULL`,
      [incomingMeetingDate, existingDoc.id],
    );
    const refreshed = await client.query(
      `SELECT * FROM documents WHERE id = $1::uuid`,
      [existingDoc.id],
    );
    return {
      document: decodeDocument(
        toDocumentRow(
          _requireFirstRow(refreshed.rows[0], "insertDocumentWithDedup heal refresh"),
        ),
      ),
      isNew: false,
    };
  }
  return {
    document: existingDoc,
    isNew: false,
  };
}

const _REFRESH_COLLAPSE_MIN_EXISTING_PAGES = 5;

const _REFRESH_COLLAPSE_RATIO_DENOMINATOR = 10;

async function _refreshDocumentInPlace(
  client: DbClient,
  existingDoc: Document,
  params: InsertDocumentParams,
  contentHash: string,
): Promise<DocumentInsertResult> {
  if (
    existingDoc.pageCount >= _REFRESH_COLLAPSE_MIN_EXISTING_PAGES &&
    params.pages.length * _REFRESH_COLLAPSE_RATIO_DENOMINATOR < existingDoc.pageCount
  ) {
    throw new Error(
      `refuse to refresh document ${existingDoc.id} in place: ` +
        `page count would collapse ${existingDoc.pageCount} -> ${params.pages.length} ` +
        `(source ${params.source}). A refresh retaining under ` +
        `1/${_REFRESH_COLLAPSE_RATIO_DENOMINATOR} of the existing pages is rejected — ` +
        `the usual cause is the download capturing an interstitial, login wall or ` +
        `video-player page instead of the artifact. Verify what the source now serves ` +
        `before re-running.`,
    );
  }
  if (
    existingDoc.pageCount >= _REFRESH_COLLAPSE_MIN_EXISTING_PAGES &&
    existingDoc.pageCount * _REFRESH_COLLAPSE_RATIO_DENOMINATOR < params.pages.length
  ) {
    throw new Error(
      `refuse to refresh document ${existingDoc.id} in place: ` +
        `page count would expand ${existingDoc.pageCount} -> ${params.pages.length} ` +
        `(source ${params.source}). A refresh growing past ` +
        `${_REFRESH_COLLAPSE_RATIO_DENOMINATOR}x the existing pages is rejected — ` +
        `the usual cause is an artifact path resolving to a different document that ` +
        `shares a basename. Verify the artifact is this document before re-running.`,
    );
  }
  const incomingMeetingDate = _liftIncomingMeetingDate(
    params.metadata,
    params.meetingDate,
  );
  const finalMeetingDate =
    incomingMeetingDate !== null ? incomingMeetingDate : existingDoc.meetingDate;
  const finalMetadata: Record<string, unknown> = { ...params.metadata };
  if (finalMeetingDate !== null) {
    finalMetadata["meetingDate"] = finalMeetingDate;
  }

  await client.query(
    `UPDATE documents
        SET title = $1,
            page_count = $2,
            format = $3,
            metadata = $4::jsonb,
            content_hash = $5,
            meeting_date = $6::date,
            file_sha256 = NULL,
            file_byte_length = NULL,
            file_media_type = NULL
      WHERE id = $7::uuid
        AND tenant_id = $8::uuid`,
    [
      params.title,
      params.pages.length,
      params.format,
      JSON.stringify(finalMetadata),
      contentHash,
      finalMeetingDate,
      existingDoc.id,
      params.tenantId,
    ],
  );
  await _linkCategoryIfDivergent(
    client,
    existingDoc.id,
    existingDoc.category,
    params.category,
  );
  const refreshed = await client.query(
    `SELECT * FROM documents WHERE id = $1::uuid`,
    [existingDoc.id],
  );
  return {
    document: decodeDocument(
      toDocumentRow(
        _requireFirstRow(refreshed.rows[0], "insertDocumentWithDedup refresh re-read"),
      ),
    ),
    isNew: true,
  };
}

export async function insertDocumentWithDedup(
  client: DbClient,
  params: InsertDocumentParams,
): Promise<DocumentInsertResult> {
  const contentHash = sha256HexOfStrings(params.pages);
  if (params.source.length > 0) {
    const sourceMatch = await client.query(
      `SELECT * FROM documents
        WHERE tenant_id = $1::uuid
          AND doc_dedup_group_key(tenant_id, source)
              = doc_dedup_group_key($1::uuid, $2)
        ORDER BY created_at ASC, id ASC
        LIMIT 1`,
      [params.tenantId, params.source],
    );
    const sourceRow = sourceMatch.rows[0];
    if (sourceRow !== undefined) {
      const sourceDoc = decodeDocument(toDocumentRow(sourceRow));
      if (sourceDoc.contentHash === contentHash) {
        return _resolveExistingDocument(client, sourceDoc, params);
      }
      const hashMatch = await client.query(
        `SELECT * FROM documents
          WHERE tenant_id = $1::uuid
            AND content_hash = $2
            AND file_sha256 IS NULL`,
        [params.tenantId, contentHash],
      );
      const hashRow = hashMatch.rows[0];
      if (hashRow !== undefined) {

        return _resolveExistingDocument(
          client,
          decodeDocument(toDocumentRow(hashRow)),
          params,
        );
      }
      return _refreshDocumentInPlace(client, sourceDoc, params, contentHash);
    }
  }
  const insertValues = encodeDocumentInsert({
    tenantId: params.tenantId,
    title: params.title,
    source: params.source,
    pageCount: params.pages.length,
    format: params.format,
    category: params.category,
    metadata: params.metadata,
    contentHash,
    meetingDate: params.meetingDate,
  });
  const docResult = await client.query(
    `INSERT INTO documents (tenant_id, title, source, page_count, format, category, metadata, content_hash, meeting_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (tenant_id, content_hash) WHERE file_sha256 IS NULL DO NOTHING
     RETURNING *`,
    [...insertValues],
  );
  const freshRow = docResult.rows[0];
  if (freshRow !== undefined) {
    return {
      document: decodeDocument(toDocumentRow(freshRow)),
      isNew: true,
    };
  }
  const existing = await client.query(
    `SELECT * FROM documents
      WHERE tenant_id = $1::uuid
        AND content_hash = $2
        AND file_sha256 IS NULL`,
    [params.tenantId, contentHash],
  );
  return _resolveExistingDocument(
    client,
    decodeDocument(
      toDocumentRow(
        _requireFirstRow(existing.rows[0], "insertDocumentWithDedup conflict-resolve"),
      ),
    ),
    params,
  );
}

