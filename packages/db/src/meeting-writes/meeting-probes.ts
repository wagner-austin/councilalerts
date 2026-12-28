import type { PlatformKeyType } from "@councilalerts/shared";
import type { DbClient } from "../_test_hooks.js";

export async function meetingHasNoAgendaItems(
  client: DbClient,
  meetingId: number,
): Promise<boolean> {
  const result = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM mtg_agenda_items WHERE meeting_id = $1::int
     ) AS has_any`,
    [meetingId],
  );
  return result.rows[0]?.["has_any"] !== true;
}

export async function meetingCarriesKeyType(
  client: DbClient,
  meetingId: number,
  keyType: PlatformKeyType | null,
): Promise<boolean> {
  if (keyType === null) {
    return false;
  }
  const result = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM mtg_platform_keys WHERE meeting_id = $1::int AND key_type = $2::text
     ) AS carries`,
    [meetingId, keyType],
  );
  return result.rows[0]?.["carries"] === true;
}
