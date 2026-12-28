import type { DbClient } from "../_test_hooks.js";
import { decodeMtgAgendaItem } from "../types/mtg-agenda-item.js";
import type { MtgAgendaItem } from "../types/mtg-agenda-item.js";

import {
  _requireFirstRow,
  toMtgAgendaItemRow,
} from "./_row-mapping.js";

export interface InsertMtgAgendaItemParams {
  readonly meetingId: number;
  readonly number: string;
  readonly title: string;
  readonly section: string | null;
  readonly action: string | null;
  readonly description: string | null;

  readonly position: number;
}

export async function insertMtgAgendaItem(
  client: DbClient,
  params: InsertMtgAgendaItemParams,
): Promise<MtgAgendaItem> {
  const result = await client.query(
    `INSERT INTO mtg_agenda_items
       (meeting_id, number, title, section, action, description, position)
     SELECT $1::int, $2::text, $3::text, $4::text, $5::text, $6::text, $7::int
      WHERE EXISTS (SELECT 1 FROM mtg_meetings WHERE id = $1::int)
     RETURNING *`,
    [
      params.meetingId,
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
      _requireFirstRow(result.rows[0], "insertMtgAgendaItem"),
    ),
  );
}
