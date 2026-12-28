import { PLATFORM_KEY_PARSE_REVISIONS, type PlatformKey } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

interface StampParseRevisionParams {

  readonly tenantId: string;
  readonly meetingId: number;

  readonly platformKeys: readonly PlatformKey[];
}

export async function stampParseRevision(client: DbClient, params: StampParseRevisionParams): Promise<number> {
  const result = await client.query(
    `UPDATE mtg_platform_keys k
        SET parse_revision = r.revision
       FROM unnest($3::text[], $4::text[], $5::int[]) AS r(key_type, key_value, revision)
      WHERE k.meeting_id = $1::int
        AND k.key_type   = r.key_type
        AND k.key_value  = r.key_value
        AND EXISTS (
          SELECT 1 FROM mtg_meetings m
            JOIN mtg_bodies b ON b.id = m.body_id
           WHERE m.id = k.meeting_id
             AND b.tenant_id = $2::uuid
        )
      RETURNING k.id`,
    [
      params.meetingId,
      params.tenantId,
      params.platformKeys.map((key) => key.keyType),
      params.platformKeys.map((key) => key.keyValue),
      params.platformKeys.map((key) => PLATFORM_KEY_PARSE_REVISIONS[key.keyType]),
    ],
  );
  return result.rows.length;
}
