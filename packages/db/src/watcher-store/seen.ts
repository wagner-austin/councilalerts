import { requireString } from "@councilalerts/shared";
import type { DbClient, QueryResult } from "../_test_hooks.js";
import { encodeWatcherSeenInsert } from "../types/watcher-seen.js";
import {
  RETRY_BACKOFF_BASE_SECONDS,
  RETRY_BACKOFF_CAP_SECONDS,
  RETRY_BACKOFF_MAX_EXPONENT,
} from "./retry-backoff.js";

interface WatcherSeenItemParams {
  readonly watcherId: number;
  readonly itemKey: string;
  readonly itemTitle: string;
  readonly meetingId: number | null;
}

export async function hasWatcherSeenHistory(
  client: DbClient,
  watcherId: number,
): Promise<boolean> {
  const result: QueryResult = await client.query(
    `SELECT 1 FROM watcher_seen
      WHERE watcher_id = $1
        AND ever_resolved
        AND watcher_id IN (SELECT id FROM watcher_configs)
      LIMIT 1`,
    [watcherId],
  );
  return result.rows.length > 0;
}

export async function getWatcherSeenKeys(
  client: DbClient,
  watcherId: number,
): Promise<ReadonlySet<string>> {
  const result: QueryResult = await client.query(
    `SELECT item_key FROM watcher_seen
      WHERE watcher_id = $1
        AND (retry_eligible_after IS NULL
             OR retry_eligible_after > now())
        AND watcher_id IN (SELECT id FROM watcher_configs)`,
    [watcherId],
  );
  const keys = new Set<string>();
  for (const row of result.rows) {
    keys.add(requireString(row["item_key"], "watcher_seen.item_key"));
  }
  return keys;
}

export async function markWatcherItemSeen(
  client: DbClient,
  params: WatcherSeenItemParams,
): Promise<void> {
  const insertValues = encodeWatcherSeenInsert({
    watcherId: params.watcherId,
    itemKey: params.itemKey,
    itemTitle: params.itemTitle,
    meetingId: params.meetingId,
  });
  await client.query(
    `INSERT INTO watcher_seen (watcher_id, item_key, item_title, meeting_id)
     SELECT $1, $2, $3, $4
      WHERE EXISTS (SELECT 1 FROM watcher_configs WHERE id = $1)
     ON CONFLICT (watcher_id, item_key)
     DO UPDATE SET retry_eligible_after = NULL,
                   failure_streak = 0,
                   ever_resolved = TRUE,
                   meeting_id = COALESCE(EXCLUDED.meeting_id,
                                         watcher_seen.meeting_id)`,
    [...insertValues],
  );
}

export async function deferWatcherItemRetry(
  client: DbClient,
  params: WatcherSeenItemParams,
): Promise<void> {
  const insertValues = encodeWatcherSeenInsert({
    watcherId: params.watcherId,
    itemKey: params.itemKey,
    itemTitle: params.itemTitle,
    meetingId: params.meetingId,
  });
  await client.query(
    `INSERT INTO watcher_seen
            (watcher_id, item_key, item_title, meeting_id,
             failure_streak, ever_resolved, last_failure_at,
             retry_eligible_after)
     SELECT $1, $2, $3, $4, 1, FALSE, now(),
            now() + make_interval(secs => LEAST($6::float8, $5::float8))
      WHERE EXISTS (SELECT 1 FROM watcher_configs WHERE id = $1)
     ON CONFLICT (watcher_id, item_key)
     DO UPDATE SET failure_streak = watcher_seen.failure_streak + 1,
                   last_failure_at = now(),
                   retry_eligible_after = now() + make_interval(
                     secs => LEAST(
                       $6::float8,
                       $5::float8 * power(
                         2,
                         LEAST(watcher_seen.failure_streak, $7::int)))),
                   meeting_id = COALESCE(EXCLUDED.meeting_id,
                                         watcher_seen.meeting_id)`,
    [
      ...insertValues,
      RETRY_BACKOFF_BASE_SECONDS,
      RETRY_BACKOFF_CAP_SECONDS,
      RETRY_BACKOFF_MAX_EXPONENT,
    ],
  );
}
