import { encodeUnfiledListing, recordedRunColumns } from "@councilalerts/civic-sources";
import type { SourceObservation } from "@councilalerts/civic-sources";
import { appendPaginationParams, extractTotalCount } from "@councilalerts/shared";
import type { JobStatus, PaginatedQueryResult } from "@councilalerts/shared";
import type { DbClient, QueryResult } from "../_test_hooks.js";
import {
  decodeWatcherRun,
  encodeWatcherRunCompleteUpdate,
} from "../types/watcher-run.js";
import type { WatcherRun } from "../types/watcher-run.js";
import { toWatcherRunRow } from "./row-decoders.js";

interface CompleteWatcherRunParams {
  readonly runId: number;
  readonly status: JobStatus.Completed | JobStatus.Failed;
  readonly itemsFound: number;
  readonly itemsSucceeded: number;
  readonly itemsTerminallyFailed: number;
  readonly itemsSkipped: number;
  readonly itemsPending: number;
  readonly errorMessage?: string;
  readonly sourceObservation?: SourceObservation;
  readonly failureClass?: string;
}

export async function claimWatcherRun(
  client: DbClient,
  tenantId: string,
  watcherId: number,
  minIntervalMinutes: number,
  targetedPlatformKeys?: readonly string[],
): Promise<WatcherRun | null> {
  const result: QueryResult = await client.query(
    "SELECT * FROM claim_watcher_run($1::int, $2::uuid, $3::int, $4::text[])",
    [
      watcherId,
      tenantId,
      minIntervalMinutes,
      targetedPlatformKeys === undefined ? null : [...targetedPlatformKeys],
    ],
  );
  const [firstRow] = result.rows;
  if (firstRow === undefined) {
    return null;
  }
  return decodeWatcherRun(toWatcherRunRow(firstRow));
}

export async function completeWatcherRun(
  client: DbClient,
  params: CompleteWatcherRunParams,
): Promise<WatcherRun> {
  const updateParams = params.errorMessage !== undefined
    ? {
      status: params.status,
      itemsFound: params.itemsFound,
      itemsSucceeded: params.itemsSucceeded,
      itemsTerminallyFailed: params.itemsTerminallyFailed,
      itemsSkipped: params.itemsSkipped,
      itemsPending: params.itemsPending,
      errorMessage: params.errorMessage,
    }
    : {
      status: params.status,
      itemsFound: params.itemsFound,
      itemsSucceeded: params.itemsSucceeded,
      itemsTerminallyFailed: params.itemsTerminallyFailed,
      itemsSkipped: params.itemsSkipped,
      itemsPending: params.itemsPending,
    };
  const updateValues = encodeWatcherRunCompleteUpdate(updateParams);
  const observation = params.sourceObservation;
  const recorded = recordedRunColumns(
    observation === undefined ? null : observation.recordingsSinceFloor,
  );
  const result: QueryResult = await client.query(
    `UPDATE watcher_runs
        SET status = $1,
            items_found = $2,
            items_succeeded = $3,
            items_terminally_failed = $4,
            items_skipped = $5,
            error_message = $6,
            items_pending = $7,
            source_observed_count = $9,
            source_newest_meeting_date = $10,
            source_candidate_count = $11,
            failure_class = $12,
            source_since_floor_count = $13,
            source_recorded_members = $14::text[],
            source_unfiled_listings = $15::jsonb,
            source_recorded_recordings = $16::jsonb
      WHERE id = $8
        AND status = 'processing'
        AND watcher_id IN (SELECT id FROM watcher_configs)
      RETURNING *`,
    [
      ...updateValues,
      params.runId,
      observation === undefined ? null : observation.count,
      observation === undefined ? null : observation.newestMeetingDate,
      observation === undefined ? null : observation.candidateCount,
      params.failureClass ?? null,
      observation === undefined ? null : observation.sinceFloorCount,
      recorded.members,
      observation === undefined
        ? null
        : JSON.stringify(observation.unfiled.map(encodeUnfiledListing)),
      recorded.recordings,
    ],
  );
  const [firstRow] = result.rows;
  if (firstRow === undefined) {
    const current = await client.query(
      "SELECT status FROM watcher_runs WHERE id = $1::int",
      [params.runId],
    );
    const status = current.rows[0]?.["status"];
    if (status !== undefined) {
      throw new Error(
        `completeRun: run ${String(params.runId)} is already ` +
          `'${String(status)}', not 'processing' — it was terminated ` +
          `by the reaper while this runner was still working. The ` +
          `run's own result is discarded; the reaper's verdict stands.`,
      );
    }
    throw new Error(
      `completeRun: no watcher_runs row with id=${String(params.runId)} for tenant`,
    );
  }
  return decodeWatcherRun(toWatcherRunRow(firstRow));
}

export async function getWatcherRun(
  client: DbClient,
  runId: number,
): Promise<WatcherRun | undefined> {
  const result: QueryResult = await client.query(
    `SELECT * FROM watcher_runs
      WHERE id = $1
        AND watcher_id IN (SELECT id FROM watcher_configs)`,
    [runId],
  );
  const [firstRow] = result.rows;
  if (firstRow === undefined) {
    return undefined;
  }
  return decodeWatcherRun(toWatcherRunRow(firstRow));
}

export async function listWatcherRuns(
  client: DbClient,
  watcherId: number,
  offset: number,
  limit: number,
): Promise<PaginatedQueryResult<WatcherRun>> {
  const sqlParams: (string | number)[] = [watcherId];
  const pagination = appendPaginationParams(sqlParams, 2, offset, limit);
  const result: QueryResult = await client.query(
    `SELECT *, COUNT(*) OVER () AS total_count
     FROM watcher_runs
     WHERE watcher_id = $1
       AND watcher_id IN (SELECT id FROM watcher_configs)
     ORDER BY ran_at DESC${pagination}`,
    sqlParams,
  );
  return {
    rows: result.rows.map((row) => decodeWatcherRun(toWatcherRunRow(row))),
    total: extractTotalCount(result.rows),
  };
}
