import { requireNumber } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

import { _requireFirstRow } from "./_row-mapping.js";

interface RecordSourceListsParams {

  readonly tenantId: string;
  readonly meetingId: number;

  readonly unplacedDocuments: readonly string[] | null;

  readonly unservedDocuments: readonly string[];
}

export async function recordSourceLists(client: DbClient, params: RecordSourceListsParams): Promise<number> {
  const result = await client.query(
    `UPDATE mtg_meetings
        SET source_unplaced = $3::text[],
            source_unserved = $4::text[]
      WHERE id = $1::int
        AND EXISTS (
          SELECT 1 FROM mtg_bodies
           WHERE id = mtg_meetings.body_id
             AND tenant_id = $2::uuid
        )
      RETURNING id`,
    [params.meetingId, params.tenantId, params.unplacedDocuments, params.unservedDocuments],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `recordSourceLists(tenant=${params.tenantId.slice(0, 8)}…, meetingId=${String(params.meetingId)})`,
  );
  return requireNumber(row["id"], "mtg_meetings.id");
}
