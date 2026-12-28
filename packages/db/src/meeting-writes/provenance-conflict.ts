import {
  encodePlatformKey,
  PlatformKeyType,
  requireMember,
  requireNumber,
  requireString,
} from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

export interface PlatformKeyOwner {

  readonly meetingId: number;

  readonly keyType: PlatformKeyType;

  readonly keyValue: string;
}

function decodePlatformKeyOwner(
  row: Record<string, unknown>,
): PlatformKeyOwner {
  return Object.freeze({
    meetingId: requireNumber(row["meeting_id"], "mtg_platform_keys.meeting_id"),
    keyType: requireMember(
      row["key_type"],
      "mtg_platform_keys.key_type",
      PlatformKeyType,
    ),
    keyValue: requireString(row["key_value"], "mtg_platform_keys.key_value"),
  });
}

export function formatProvenanceConflict(
  bodyId: number,
  owners: readonly PlatformKeyOwner[],
): string {
  const meetingIds = [...new Set(owners.map((o) => o.meetingId))].sort(
    (a, b) => a - b,
  );
  const holdings = owners
    .map(
      (o) =>
        `meeting ${String(o.meetingId)} holds ${o.keyType}=${o.keyValue}`,
    )
    .join("; ");
  return (
    `the incoming recording's platform keys belong to ${String(meetingIds.length)} ` +
    `different meetings of body ${String(bodyId)}: ${holdings}. The rows describe ` +
    `one meeting split in two; merge them (mergeMeetingInto, packages/db) ` +
    `before this recording can be registered`
  );
}

export class MeetingProvenanceConflictError extends Error {

  public readonly bodyId: number;

  public readonly owners: readonly PlatformKeyOwner[];

  public constructor(bodyId: number, owners: readonly PlatformKeyOwner[]) {
    super(formatProvenanceConflict(bodyId, owners));

    this.name = "MeetingProvenanceConflictError";
    this.bodyId = bodyId;
    this.owners = Object.freeze([...owners]);
  }
}

export async function findPlatformKeyOwners(
  client: DbClient,
  tenantId: string,
  bodyId: number,
  platformKeys: readonly PlatformKey[],
): Promise<readonly PlatformKeyOwner[]> {
  if (platformKeys.length === 0) return Object.freeze([]);
  const placeholders: string[] = [];
  const params: Array<string | number> = [];
  let i = 1;
  for (const key of platformKeys) {
    const encoded = encodePlatformKey(key);
    placeholders.push(`($${String(i)}::text, $${String(i + 1)}::text)`);
    params.push(encoded.key_type, encoded.key_value);
    i += 2;
  }
  params.push(bodyId);
  params.push(tenantId);
  const result = await client.query(
    `SELECT k.meeting_id, k.key_type, k.key_value
       FROM mtg_platform_keys k
       JOIN mtg_meetings m ON m.id = k.meeting_id
       JOIN mtg_bodies b ON b.id = m.body_id
      WHERE (k.key_type, k.key_value) IN (${placeholders.join(", ")})
        AND m.body_id = $${String(i)}::int
        AND b.tenant_id = $${String(i + 1)}::uuid
      ORDER BY k.meeting_id, k.key_type, k.key_value`,
    params,
  );
  return Object.freeze(result.rows.map((row) => decodePlatformKeyOwner(row)));
}

export function countDistinctOwnerMeetings(
  owners: readonly PlatformKeyOwner[],
): number {
  return new Set(owners.map((owner) => owner.meetingId)).size;
}
