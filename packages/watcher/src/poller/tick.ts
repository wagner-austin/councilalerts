import type { DbPool } from "@councilalerts/db";
import {
  decodeWatcherConfig,
  enumerateEnabledWatcherConfigs,
  reapStuckWatcherRuns,
} from "@councilalerts/db";
import type { EnumeratedWatcherConfigRow } from "@councilalerts/db";
import { log } from "./runtime.js";
import { processWatcher } from "./process-watcher.js";
import {
  POLL_TICK_CONCURRENCY,
  REAP_STUCK_THRESHOLD_MINUTES,
} from "./tuning.js";

export interface PollTickOptions {
  readonly tenantFilter?: string;
  readonly shutdown?: AbortSignal;
}

export function selectTickWatchers(
  allRows: readonly EnumeratedWatcherConfigRow[],
  tenantFilter: string | undefined,
): readonly EnumeratedWatcherConfigRow[] {
  if (tenantFilter === undefined) {
    return allRows;
  }
  return allRows.filter((r) => r.tenant_id === tenantFilter);
}

export async function pollTick(
  pool: DbPool,
  options: PollTickOptions = {},
): Promise<void> {
  const reapedIds = await reapStuckWatcherRuns(
    pool,
    "poller_reap_stuck_runs",
    REAP_STUCK_THRESHOLD_MINUTES,
  );
  if (reapedIds.length > 0) {
    log(
      "warn",
      `Reaped ${String(reapedIds.length)} wedged watcher_runs row(s) ` +
        `past ${String(REAP_STUCK_THRESHOLD_MINUTES)} min threshold: ` +
        `ids=[${reapedIds.map(String).join(",")}]`,
    );
  }

  const allRows: readonly EnumeratedWatcherConfigRow[] =
    await enumerateEnabledWatcherConfigs(
      pool,
      "poller_enumerate_enabled_watchers",
    );
  const rows: readonly EnumeratedWatcherConfigRow[] = selectTickWatchers(
    allRows,
    options.tenantFilter,
  );
  const queue: EnumeratedWatcherConfigRow[] = [...rows];
  async function pumpNextWatcher(): Promise<void> {
    while (options.shutdown?.aborted !== true) {
      const row = queue.shift();
      if (row === undefined) return;
      const watcher = decodeWatcherConfig(row);
      await processWatcher(pool, watcher, options.shutdown);
    }
  }
  const workerCount = Math.min(POLL_TICK_CONCURRENCY, rows.length);
  const workers: Promise<void>[] = [];
  for (let i = 0; i < workerCount; i++) {
    workers.push(pumpNextWatcher());
  }
  await Promise.all(workers);
  if (options.shutdown?.aborted === true) {
    log(
      "info",
      `Poll interrupted by shutdown: ${String(queue.length)} watcher(s) left for the next poll`,
    );
  }
}
