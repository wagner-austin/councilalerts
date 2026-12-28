import { decodePlatformKey, knownPlatformKeyMember } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

interface GetPlatformKeysAwaitingMinutesForBodyParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;
}

export async function getPlatformKeysAwaitingMinutesForBody(
  client: DbClient,
  params: GetPlatformKeysAwaitingMinutesForBodyParams,
): Promise<ReadonlySet<string>> {
  const result = await client.query(
    `SELECT k.key_type, k.key_value
       FROM mtg_platform_keys k
       JOIN mtg_meetings m ON m.id = k.meeting_id
       JOIN mtg_bodies   b ON b.id = m.body_id
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.agenda_status <> 'scheduled'
        AND m.date < CURRENT_DATE
        AND m.meeting_type IS DISTINCT FROM 'cancelled'
        AND m.minutes_url IS NULL
        AND NOT mtg_meeting_minutes_indexed(
          b.tenant_id, b.jurisdiction || '.' || b.slug, m.date, m.minutes_vault_id
        )`,
    [params.tenantId, params.jurisdiction, params.bodySlug],
  );
  const keys = new Set<string>();
  for (const row of result.rows) {
    const key = decodePlatformKey(row, "mtg_platform_keys row");
    keys.add(knownPlatformKeyMember(key.keyType, key.keyValue));
  }
  return Object.freeze(keys);
}
