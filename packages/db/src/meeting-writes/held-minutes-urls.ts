import { decodePlatformKey, knownPlatformKeyMember, requireString } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

export enum HeldMeetingLink {
  Minutes = "minutes_url",
  Recording = "video_url",
}

interface GetHeldMeetingLinksForBodyParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly link: HeldMeetingLink;
}

export async function getHeldMeetingLinksForBody(
  client: DbClient,
  params: GetHeldMeetingLinksForBodyParams,
): Promise<ReadonlyMap<string, string>> {

  const result = await client.query(
    `SELECT k.key_type, k.key_value, m.${params.link} AS link
       FROM mtg_platform_keys k
       JOIN mtg_meetings m ON m.id = k.meeting_id
       JOIN mtg_bodies   b ON b.id = m.body_id
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.${params.link} IS NOT NULL`,
    [params.tenantId, params.jurisdiction, params.bodySlug],
  );
  return heldLinksFromRows(result.rows, params.link);
}

export function heldLinksFromRows(rows: readonly Record<string, unknown>[], link: HeldMeetingLink): ReadonlyMap<string, string> {
  const held = new Map<string, string>();
  for (const row of rows) {
    const key = decodePlatformKey(row, "mtg_platform_keys row");
    held.set(knownPlatformKeyMember(key.keyType, key.keyValue), requireString(row["link"], `mtg_meetings.${link}`));
  }
  return held;
}
