import { assertLinkNotBlank } from "@councilalerts/civic-sources";
import type { AttachmentKind, PageSpan } from "@councilalerts/civic-sources";
import type { MeetingPlatform } from "@councilalerts/shared";
import type {
  DbClient,
} from "../../_test_hooks.js";
import {
  decodeMtgAgendaItem,
} from "../../types/mtg-agenda-item.js";
import type {
  MtgAgendaItem,
} from "../../types/mtg-agenda-item.js";
import {
  decodeMtgAttachment,
} from "../../types/mtg-attachment.js";
import type {
  MtgAttachment,
} from "../../types/mtg-attachment.js";
import {
  _requireFirstRow,
  toMtgAgendaItemRow,
  toMtgAttachmentRow,
} from "../_row-mapping.js";

interface UpdateMtgAgendaItemParams {
  readonly agendaItemId: number;
  readonly number: string;
  readonly title: string;
  readonly section: string | null;
  readonly action: string | null;
  readonly description: string | null;

  readonly position: number;
}

export async function updateMtgAgendaItem(
  client: DbClient,
  params: UpdateMtgAgendaItemParams,
): Promise<MtgAgendaItem> {
  const result = await client.query(
    `UPDATE mtg_agenda_items
        SET number      = $2::text,
            title       = $3::text,
            section     = $4::text,
            action      = $5::text,
            description = $6::text,
            position    = $7::int
      WHERE id = $1::int
     RETURNING *`,
    [
      params.agendaItemId,
      params.number,
      params.title,
      params.section,
      params.action,
      params.description,
      params.position,
    ],
  );
  return decodeMtgAgendaItem(
    toMtgAgendaItemRow(
      _requireFirstRow(
        result.rows[0],
        `updateMtgAgendaItem(id=${String(params.agendaItemId)})`,
      ),
    ),
  );
}

interface UpdateMtgAttachmentParams {
  readonly attachmentId: number;
  readonly url: string;
  readonly title: string;
  readonly attachmentType: AttachmentKind;
  readonly content: string | null;

  readonly pages: PageSpan | null;
}

export async function updateMtgAttachment(
  client: DbClient,
  params: UpdateMtgAttachmentParams,
): Promise<MtgAttachment> {
  assertLinkNotBlank(params.url, "updateMtgAttachment: url");
  const result = await client.query(
    `UPDATE mtg_attachments
        SET url             = $2::text,
            title           = $3::text,
            attachment_type = mtg_attachment_kind($4::text, vault_doc_id),
            content         = $5::text,
            page_first      = $6::int,
            page_last       = $7::int
      WHERE id = $1::int
     RETURNING *`,
    [
      params.attachmentId,
      params.url,
      params.title,
      params.attachmentType,
      params.content,
      params.pages === null ? null : params.pages.first,
      params.pages === null ? null : params.pages.last,
    ],
  );
  return decodeMtgAttachment(
    toMtgAttachmentRow(
      _requireFirstRow(
        result.rows[0],
        `updateMtgAttachment(id=${String(params.attachmentId)})`,
      ),
    ),
  );
}

export async function placeMtgAttachment(
  client: DbClient,
  attachmentId: number,
  agendaItemId: number,
  writtenBy: MeetingPlatform | null,
): Promise<MtgAttachment> {
  const result = await client.query(
    `UPDATE mtg_attachments
        SET agenda_item_id = $2::int,
            written_by     = $3::text
      WHERE id = $1::int
     RETURNING *`,
    [attachmentId, agendaItemId, writtenBy],
  );
  return decodeMtgAttachment(
    toMtgAttachmentRow(_requireFirstRow(result.rows[0], `placeMtgAttachment(id=${String(attachmentId)})`)),
  );
}

export async function deleteMtgAgendaItem(
  client: DbClient,
  agendaItemId: number,
): Promise<void> {
  const result = await client.query(
    `DELETE FROM mtg_agenda_items WHERE id = $1::int RETURNING id`,
    [agendaItemId],
  );
  _requireFirstRow(
    result.rows[0],
    `deleteMtgAgendaItem(id=${String(agendaItemId)})`,
  );
}

export async function deleteMtgAttachment(
  client: DbClient,
  attachmentId: number,
): Promise<void> {
  const result = await client.query(
    `DELETE FROM mtg_attachments WHERE id = $1::int RETURNING id`,
    [attachmentId],
  );
  _requireFirstRow(
    result.rows[0],
    `deleteMtgAttachment(id=${String(attachmentId)})`,
  );
}

