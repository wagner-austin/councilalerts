import {
  requireDate,
  requireNumber,
  requireString,
  requireUuid,
  parseJsonbObject,
} from "@councilalerts/shared";

import { decodeNullableDateColumn } from "./_shared.js";

export interface RawDocumentRow {
  readonly id: unknown;
  readonly tenant_id: unknown;
  readonly title: unknown;
  readonly source: unknown;
  readonly page_count: unknown;
  readonly format: unknown;
  readonly category: unknown;
  readonly metadata: unknown;
  readonly content_hash: unknown;
  readonly created_at: unknown;
  readonly meeting_date: unknown;
}

export interface Document {
  readonly id: string;
  readonly tenantId: string;
  readonly title: string;
  readonly source: string;
  readonly pageCount: number;
  readonly format: string;
  readonly category: string;
  readonly metadata: Readonly<Record<string, unknown>>;

  readonly contentHash: string;
  readonly createdAt: Date;

  readonly meetingDate: string | null;
}

export function decodeDocument(row: RawDocumentRow): Document {
  return {
    id: requireUuid(row.id, "documents.id"),
    tenantId: requireUuid(row.tenant_id, "documents.tenant_id"),
    title: requireString(row.title, "documents.title"),
    source: requireString(row.source, "documents.source"),
    pageCount: requireNumber(row.page_count, "documents.page_count"),
    format: requireString(row.format, "documents.format"),
    category: requireString(row.category, "documents.category"),
    metadata: parseJsonbObject(row.metadata),
    contentHash: requireString(row.content_hash, "documents.content_hash"),
    createdAt: requireDate(row.created_at, "documents.created_at"),
    meetingDate: decodeNullableDateColumn(
      row.meeting_date,
      "documents.meeting_date",
    ),
  };
}

export function encodeDocumentInsert(doc: {
  readonly tenantId: string;
  readonly title: string;
  readonly source?: string;
  readonly pageCount: number;
  readonly format?: string;
  readonly category?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly contentHash: string;

  readonly meetingDate?: string | null;
}): readonly unknown[] {
  return [
    doc.tenantId,
    doc.title,
    doc.source ?? "",
    doc.pageCount,
    doc.format ?? "pdf",
    doc.category ?? "general",
    JSON.stringify(doc.metadata ?? {}),
    doc.contentHash,
    doc.meetingDate ?? null,
  ];
}
