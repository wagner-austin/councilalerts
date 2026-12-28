import {
  requireNumber,
} from "@councilalerts/shared";
import type {
  PlatformKey,
} from "@councilalerts/shared";
import type {
  DbClient,
} from "../../_test_hooks.js";
import {
  countDistinctOwnerMeetings,
  findPlatformKeyOwners,
  MeetingProvenanceConflictError,
} from "../provenance-conflict.js";
import type {
  InsertMtgMeetingParams,
} from "./types.js";

export async function lookupMeetingByPlatformKeys(
  client: DbClient,
  tenantId: string,
  bodyId: number,
  platformKeys: readonly PlatformKey[],
): Promise<number | null> {
  const owners = await findPlatformKeyOwners(
    client,
    tenantId,
    bodyId,
    platformKeys,
  );
  const first = owners[0];
  if (first === undefined) return null;
  if (countDistinctOwnerMeetings(owners) > 1) {
    throw new MeetingProvenanceConflictError(bodyId, owners);
  }
  return first.meetingId;
}

function _notADistinctMeeting(first: number): string {
  return `AND NOT EXISTS (
          SELECT 1 FROM mtg_platform_keys d
            JOIN unnest($${String(first)}::text[], $${String(first + 1)}::text[]) AS s(key_type, key_value)
              ON s.key_type = d.key_type AND s.key_value = d.key_value
           WHERE d.meeting_id = mm.id
        )`;
}

function _distinctKeyArrays(params: InsertMtgMeetingParams): readonly [readonly string[], readonly string[]] {
  const keys = params.distinctFrom ?? [];
  return [keys.map((key) => key.keyType), keys.map((key) => key.keyValue)];
}

export async function _trySameNameDateMatch(
  client: DbClient,
  params: InsertMtgMeetingParams,
  incomingKeyTypes: ReadonlySet<string>,
): Promise<number | null> {
  const result = await client.query(
    `SELECT mm.id
       FROM mtg_meetings mm
      WHERE mm.body_id = $1::int
        AND mm.date    = $2::date
        AND mm.agenda_status <> 'scheduled'
        AND lower(btrim(mm.name)) = lower(btrim($3::text))
        AND NOT EXISTS (
          SELECT 1 FROM mtg_platform_keys k
           WHERE k.meeting_id = mm.id
             AND k.key_type = ANY($4::text[])
        )
        ${_notADistinctMeeting(5)}
      LIMIT 2`,
    [params.bodyId, params.date, params.name, [...incomingKeyTypes], ..._distinctKeyArrays(params)],
  );
  const only = result.rows.length === 1 ? result.rows[0] : undefined;
  return only === undefined ? null : requireNumber(only["id"], "mtg_meetings.id");
}

export async function _tryCrossPlatformDateMatch(
  client: DbClient,
  params: InsertMtgMeetingParams,
  incomingKeyTypes: ReadonlySet<string>,
): Promise<number | null> {
  const result = await client.query(
    `SELECT mm.id
       FROM mtg_meetings mm
      WHERE mm.body_id    = $1::int
        AND mm.date       = $2::date
        AND mm.is_primary = true
        AND mm.name !~* 'CANCEL|CLOSED'
        AND NOT EXISTS (
          SELECT 1 FROM mtg_platform_keys k
           WHERE k.meeting_id = mm.id
             AND k.key_type = ANY($3::text[])
        )
        ${_notADistinctMeeting(4)}
      LIMIT 1`,
    [params.bodyId, params.date, [...incomingKeyTypes], ..._distinctKeyArrays(params)],
  );
  const row = result.rows[0];
  if (row === undefined) return null;
  return requireNumber(row["id"], "mtg_meetings.id");
}
