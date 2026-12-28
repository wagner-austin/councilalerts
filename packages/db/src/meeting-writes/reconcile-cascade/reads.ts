import { AttachmentKind } from "@councilalerts/civic-sources";
import { requireMember, requireNumber } from "@councilalerts/shared";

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

export async function getMtgAgendaItemsForMeeting(
  client: DbClient,
  meetingId: number,
): Promise<readonly MtgAgendaItem[]> {
  const result = await client.query(
    `SELECT * FROM mtg_agenda_items
      WHERE meeting_id = $1::int
      ORDER BY position ASC, id ASC`,
    [meetingId],
  );
  const decoded: MtgAgendaItem[] = [];
  for (const row of result.rows) {
    decoded.push(decodeMtgAgendaItem(toMtgAgendaItemRow(row)));
  }
  return Object.freeze(decoded);
}

export async function getFirstMtgAgendaItemIdForMeeting(
  client: DbClient,
  meetingId: number,
): Promise<number | null> {
  const result = await client.query(
    `SELECT id FROM mtg_agenda_items
      WHERE meeting_id = $1::int
      ORDER BY position ASC, id ASC
      LIMIT 1`,
    [meetingId],
  );
  const first = result.rows[0];
  return first === undefined
    ? null
    : requireNumber(
      first["id"],
      `getFirstMtgAgendaItemIdForMeeting(meetingId=${String(meetingId)})`,
    );
}

export async function getMtgAttachmentsForAgendaItem(
  client: DbClient,
  agendaItemId: number,
): Promise<readonly MtgAttachment[]> {
  const result = await client.query(
    `SELECT * FROM mtg_attachments
      WHERE agenda_item_id = $1::int
      ORDER BY id ASC`,
    [agendaItemId],
  );
  const decoded: MtgAttachment[] = [];
  for (const row of result.rows) {
    decoded.push(decodeMtgAttachment(toMtgAttachmentRow(row)));
  }
  return Object.freeze(decoded);
}

export async function storedAttachmentKind(
  client: DbClient,
  parsed: AttachmentKind,
  row: MtgAttachment,
): Promise<AttachmentKind> {
  if (parsed === row.attachmentType) {
    return parsed;
  }
  const result = await client.query(
    "SELECT mtg_attachment_kind($1::text, $2::uuid) AS kind",
    [parsed, row.vaultDocId],
  );
  const answer = _requireFirstRow(result.rows[0], `storedAttachmentKind(id=${String(row.id)})`);
  return requireMember(answer["kind"], "mtg_attachment_kind", AttachmentKind);
}

