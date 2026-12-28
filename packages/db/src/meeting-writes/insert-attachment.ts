import { assertLinkNotBlank } from "@councilalerts/civic-sources";
import type { AttachmentKind, PageSpan } from "@councilalerts/civic-sources";
import type { MeetingPlatform } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import { decodeMtgAttachment, encodeMtgAttachmentInsert } from "../types/mtg-attachment.js";
import type { MtgAttachment } from "../types/mtg-attachment.js";

import {
  _requireFirstRow,
  toMtgAttachmentRow,
} from "./_row-mapping.js";

export interface InsertMtgAttachmentParams {
  readonly agendaItemId: number;
  readonly url: string;
  readonly title: string;
  readonly attachmentType: AttachmentKind;
  readonly content: string | null;

  readonly vaultDocId: string | null;

  readonly pages: PageSpan | null;

  readonly writtenBy: MeetingPlatform | null;
}

export async function insertMtgAttachment(
  client: DbClient,
  params: InsertMtgAttachmentParams,
): Promise<MtgAttachment> {
  assertLinkNotBlank(params.url, "insertMtgAttachment: url");
  const result = await client.query(
    `INSERT INTO mtg_attachments
       (agenda_item_id, url, title, attachment_type, content, vault_doc_id, page_first, page_last, written_by)
     SELECT $1::int, $2::text, $3::text, mtg_attachment_kind($4::text, $6::uuid), $5::text, $6::uuid, $7::int, $8::int, $9::text
      WHERE EXISTS (SELECT 1 FROM mtg_agenda_items WHERE id = $1::int)
     RETURNING *`,
    [...encodeMtgAttachmentInsert(params)],
  );
  return decodeMtgAttachment(
    toMtgAttachmentRow(
      _requireFirstRow(result.rows[0], "insertMtgAttachment"),
    ),
  );
}
