import { requireIndex, requireNullableDate } from "@councilalerts/shared";

import type { DbClient } from "./_test_hooks.js";

interface SelectNewestRecordingCountAtParams {

  readonly watcherId: number;
}

export async function selectNewestRecordingCountAt(
  client: DbClient,
  params: SelectNewestRecordingCountAtParams,
): Promise<Date | null> {
  const result = await client.query(
    `SELECT max(ran_at) AS counted_at
       FROM watcher_runs
      WHERE watcher_id = $1::int
        AND source_recorded_members IS NOT NULL`,
    [params.watcherId],
  );
  return newestRecordingCountFromRows(result.rows);
}

export function newestRecordingCountFromRows(rows: readonly Record<string, unknown>[]): Date | null {
  return requireNullableDate(requireIndex(rows, 0, "max(ran_at) aggregate")["counted_at"], "watcher_runs.ran_at");
}
