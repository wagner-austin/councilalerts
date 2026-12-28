import {
  requireDate,
  requireMember,
  requireUuid,
  parseJsonbObject,
} from "@councilalerts/shared";

export enum DocumentLinkType {
  StaffReport = "staff-report",
  Attachment = "attachment",
  Supersedes = "supersedes",
  References = "references",
  Implements = "implements",
  SameMeetingCompanion = "same-meeting-companion",
}

export interface DocumentLink {
  readonly id: string;
  readonly tenantId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly linkType: DocumentLinkType;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly createdAt: Date;
}

export interface RawDocumentLinkRow {
  readonly id: unknown;
  readonly tenant_id: unknown;
  readonly source_id: unknown;
  readonly target_id: unknown;
  readonly link_type: unknown;
  readonly metadata: unknown;
  readonly created_at: unknown;
}

export function decodeDocumentLink(row: RawDocumentLinkRow): DocumentLink {
  const id = requireUuid(row.id, "document_links.id");
  const tenantId = requireUuid(row.tenant_id, "document_links.tenant_id");
  const sourceId = requireUuid(row.source_id, "document_links.source_id");
  const targetId = requireUuid(row.target_id, "document_links.target_id");
  const linkType = requireMember(row.link_type, "document_links.link_type", DocumentLinkType);
  return {
    id,
    tenantId,
    sourceId,
    targetId,
    linkType,
    metadata: parseJsonbObject(row.metadata),
    createdAt: requireDate(row.created_at, "document_links.created_at"),
  };
}
