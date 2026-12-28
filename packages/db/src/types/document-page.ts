import { requireNumber, requireString, requireUuid } from "@councilalerts/shared";

export interface RawDocumentPageRow {
  readonly id: unknown;
  readonly document_id: unknown;
  readonly page_number: unknown;
  readonly content: unknown;
}

export interface DocumentPage {
  readonly id: string;
  readonly documentId: string;
  readonly pageNumber: number;
  readonly content: string;
}

export function decodeDocumentPage(row: RawDocumentPageRow): DocumentPage {
  return {
    id: requireUuid(row.id, "document_pages.id"),
    documentId: requireUuid(row.document_id, "document_pages.document_id"),
    pageNumber: requireNumber(row.page_number, "document_pages.page_number"),
    content: requireString(row.content, "document_pages.content"),
  };
}

export function encodeDocumentPageInsert(page: {
  readonly documentId: string;
  readonly pageNumber: number;
  readonly content: string;
}): readonly unknown[] {
  return [page.documentId, page.pageNumber, page.content];
}
