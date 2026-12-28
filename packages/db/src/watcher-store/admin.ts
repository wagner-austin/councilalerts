import { requireNumber } from "@councilalerts/shared";
import type { DbPool } from "../_test_hooks.js";
import type { RawWatcherConfigRow } from "../types/watcher-config.js";
import { toWatcherConfigRow } from "./row-decoders.js";

export interface EnumeratedWatcherConfigRow extends RawWatcherConfigRow {
  readonly last_ran_at: Date | string | null;
}

export async function reclaimAbandonedWatcherRuns(
  pool: DbPool,
  workerPurpose: string,
  tenantId: string | null,
): Promise<readonly number[]> {
  if (workerPurpose.trim().length === 0) {
    throw new Error("reclaimAbandonedWatcherRuns: workerPurpose must be non-empty");
  }
  const queryResult = await pool.query(
    `UPDATE watcher_runs wr
        SET status = 'failed',
            error_message = 'abandoned by previous process exit'
       FROM watcher_configs wc
      WHERE wr.watcher_id = wc.id
        AND wr.status = 'processing'
        AND ($1::uuid IS NULL OR wc.tenant_id = $1::uuid)
      RETURNING wr.id`,
    [tenantId],
  );
  return queryResult.rows.map((row) => requireNumber(row["id"], "watcher_runs.id"));
}

export async function reapStuckWatcherRuns(
  pool: DbPool,
  workerPurpose: string,
  thresholdMinutes: number,
): Promise<readonly number[]> {
  if (workerPurpose.trim().length === 0) {
    throw new Error("reapStuckWatcherRuns: workerPurpose must be non-empty");
  }
  if (!Number.isInteger(thresholdMinutes) || thresholdMinutes <= 0) {
    throw new Error(`reapStuckWatcherRuns: thresholdMinutes must be positive, got ${String(thresholdMinutes)}`);
  }
  const queryResult = await pool.query(
    `UPDATE watcher_runs
        SET status = 'failed',
            error_message = 'reaped stuck run'
      WHERE status = 'processing'
        AND ran_at < now() - make_interval(mins => $1)
      RETURNING id`,
    [thresholdMinutes],
  );
  return queryResult.rows.map((row) => requireNumber(row["id"], "watcher_runs.id"));
}

export async function enumerateEnabledWatcherConfigs(
  pool: DbPool,
  workerPurpose: string,
): Promise<readonly EnumeratedWatcherConfigRow[]> {
  if (workerPurpose.trim().length === 0) {
    throw new Error("enumerateEnabledWatcherConfigs: workerPurpose must be non-empty");
  }
  const queryResult = await pool.query(
    `SELECT wc.id, wc.tenant_id, wc.name, wc.source_type, wc.source_config,
            wc.poll_interval_minutes, wc.actions, wc.enabled, wc.created_at,
            wc.updated_at, wc.last_reconciled_at, wc.bootstrap_max_age_days,
            wc.dispatch_max_per_run, wc.freshness_threshold_hours,
            lr.last_ran_at
       FROM watcher_configs wc
       LEFT JOIN LATERAL (
         SELECT max(wr.ran_at) AS last_ran_at
           FROM watcher_runs wr
          WHERE wr.watcher_id = wc.id
       ) lr ON true
      WHERE wc.enabled = true
      ORDER BY wc.id`,
  );
  return queryResult.rows.map((row) => {
    const base = toWatcherConfigRow(row);
    const rawLast = row["last_ran_at"];
    const last_ran_at =
      rawLast instanceof Date || typeof rawLast === "string" ? rawLast : null;
    return { ...base, last_ran_at };
  });
}
