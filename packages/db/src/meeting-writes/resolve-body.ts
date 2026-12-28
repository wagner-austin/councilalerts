import { requireNumber } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

import { _requireFirstRow } from "./_row-mapping.js";

export async function resolveBodyId(
  client: DbClient,
  tenantId: string,
  jurisdiction: string,
  slug: string,
): Promise<number> {
  const result = await client.query(
    `SELECT id FROM mtg_bodies
      WHERE tenant_id = $1::uuid
        AND jurisdiction = $2
        AND slug = $3`,
    [tenantId, jurisdiction, slug],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `resolveBodyId(tenant=${tenantId.slice(0, 8)}…, jurisdiction=${jurisdiction}, slug=${slug})`,
  );
  return requireNumber(row["id"], "mtg_bodies.id");
}
