import { AttachmentKind, requirePageSpan, type PageSpan } from "@councilalerts/civic-sources";
import {
  MeetingPlatform,
  requireMember,
  requireNumber,
  requireString,
  requireUuid,
} from "@councilalerts/shared";

export interface RawMtgAttachmentRow {
  readonly id: unknown;
  readonly agenda_item_id: unknown;
  readonly url: unknown;
  readonly title: unknown;
  readonly attachment_type: unknown;
  readonly content: unknown;
  readonly vault_doc_id: unknown;
  readonly recovery_url: unknown;
  readonly page_first: unknown;
  readonly page_last: unknown;
  readonly written_by: unknown;
}

export interface MtgAttachment {
  readonly id: number;
  readonly agendaItemId: number;
  readonly url: string;
  readonly title: string;
  readonly attachmentType: AttachmentKind;
  readonly content: string | null;

  readonly vaultDocId: string | null;

  readonly recoveryUrl: string | null;

  readonly pages: PageSpan | null;

  readonly writtenBy: MeetingPlatform | null;
}

function decodePageSpanCells(first: unknown, last: unknown): PageSpan | null {
  if (first === null && last === null) {
    return null;
  }
  return requirePageSpan(
    requireNumber(first, "mtg_attachments.page_first"),
    requireNumber(last, "mtg_attachments.page_last"),
    "mtg_attachments.page_first..page_last",
  );
}

export function decodeMtgAttachment(row: RawMtgAttachmentRow): MtgAttachment {
  return {
    id: requireNumber(row.id, "mtg_attachments.id"),
    agendaItemId: requireNumber(row.agenda_item_id, "mtg_attachments.agenda_item_id"),
    url: requireString(row.url, "mtg_attachments.url"),
    title: requireString(row.title, "mtg_attachments.title"),
    attachmentType: requireMember(
      row.attachment_type,
      "mtg_attachments.attachment_type",
      AttachmentKind,
    ),
    content: row.content === null
      ? null
      : requireString(row.content, "mtg_attachments.content"),
    vaultDocId: row.vault_doc_id === null
      ? null
      : requireUuid(row.vault_doc_id, "mtg_attachments.vault_doc_id"),
    recoveryUrl: row.recovery_url === null
      ? null
      : requireString(row.recovery_url, "mtg_attachments.recovery_url"),
    pages: decodePageSpanCells(row.page_first, row.page_last),
    writtenBy: row.written_by === null
      ? null
      : requireMember(row.written_by, "mtg_attachments.written_by", MeetingPlatform),
  };
}

export function encodeMtgAttachmentInsert(attachment: {
  readonly agendaItemId: number;
  readonly url: string;
  readonly title: string;
  readonly attachmentType: AttachmentKind;
  readonly content: string | null;
  readonly vaultDocId: string | null;
  readonly pages: PageSpan | null;
  readonly writtenBy: MeetingPlatform | null;
}): readonly unknown[] {
  return [
    attachment.agendaItemId,
    attachment.url,
    attachment.title,
    attachment.attachmentType,
    attachment.content,
    attachment.vaultDocId,
    attachment.pages === null ? null : attachment.pages.first,
    attachment.pages === null ? null : attachment.pages.last,
    attachment.writtenBy,
  ];
}
