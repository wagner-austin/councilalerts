import {
  appendPaginationParams,
  extractTotalCount,
  requireNumber,
} from "@councilalerts/shared";
import type { PaginatedQueryResult } from "@councilalerts/shared";
import type { DbClient, QueryResult } from "../_test_hooks.js";
import type { WatcherAction } from "../types/watcher-action.js";
import { decodeWatcherConfig } from "../types/watcher-config.js";
import type { WatcherConfig } from "../types/watcher-config.js";
import { toWatcherConfigRow } from "./row-decoders.js";

interface UpdateWatcherConfigParams {
  readonly id: number;
  readonly enabled?: boolean;
  readonly pollIntervalMinutes?: number;
  readonly actions?: readonly WatcherAction[];
  readonly bootstrapMaxAgeDays?: number | null;
  readonly dispatchMaxPerRun?: number | null;
}

interface ListWatcherConfigsParams {
  readonly offset: number;
  readonly limit: number;
  readonly name?: string;
}

interface GetWatcherConfigParams {
  readonly id?: number;
  readonly name?: string;
}

export async function updateWatcherConfig(
  client: DbClient,
  params: UpdateWatcherConfigParams,
): Promise<WatcherConfig | undefined> {
  const setClauses: string[] = [];
  const values: unknown[] = [];
  let idx = 1;
  if (params.enabled !== undefined) {
    setClauses.push(`enabled = $${String(idx)}`);
    values.push(params.enabled);
    idx++;
  }
  if (params.pollIntervalMinutes !== undefined) {
    setClauses.push(`poll_interval_minutes = $${String(idx)}`);
    values.push(params.pollIntervalMinutes);
    idx++;
  }
  if (params.actions !== undefined) {
    setClauses.push(`actions = $${String(idx)}`);
    values.push(JSON.stringify(params.actions.map((a) => ({ type: a.type, config: a.config }))));
    idx++;
  }
  if (params.bootstrapMaxAgeDays !== undefined) {
    setClauses.push(`bootstrap_max_age_days = $${String(idx)}`);
    values.push(params.bootstrapMaxAgeDays);
    idx++;
  }
  if (params.dispatchMaxPerRun !== undefined) {
    setClauses.push(`dispatch_max_per_run = $${String(idx)}`);
    values.push(params.dispatchMaxPerRun);
    idx++;
  }
  if (setClauses.length === 0) {
    const existing: QueryResult = await client.query(
      "SELECT * FROM watcher_configs WHERE id = $1",
      [params.id],
    );
    const [row] = existing.rows;
    return row === undefined ? undefined : decodeWatcherConfig(toWatcherConfigRow(row));
  }
  setClauses.push("updated_at = now()");
  values.push(params.id);
  const result: QueryResult = await client.query(
    `UPDATE watcher_configs SET ${setClauses.join(", ")} WHERE id = $${String(idx)} RETURNING *`,
    values,
  );
  const [firstRow] = result.rows;
  return firstRow === undefined ? undefined : decodeWatcherConfig(toWatcherConfigRow(firstRow));
}

export async function deleteWatcherConfig(
  client: DbClient,
  id: number,
): Promise<boolean> {
  const result: QueryResult = await client.query(
    "DELETE FROM watcher_configs WHERE id = $1",
    [id],
  );
  return requireNumber(result.rowCount, "deleteConfig.rowCount") > 0;
}

export async function listWatcherConfigs(
  client: DbClient,
  params: ListWatcherConfigsParams,
): Promise<PaginatedQueryResult<WatcherConfig>> {
  const conditions: string[] = [];
  const sqlParams: (string | number)[] = [];
  let nextIdx = 1;
  if (params.name !== undefined) {
    conditions.push(`name ILIKE $${String(nextIdx)}`);
    sqlParams.push(`%${params.name}%`);
    nextIdx++;
  }
  const pagination = appendPaginationParams(sqlParams, nextIdx, params.offset, params.limit);
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const result: QueryResult = await client.query(
    `SELECT *, COUNT(*) OVER () AS total_count
     FROM watcher_configs
     ${whereClause}
     ORDER BY created_at DESC${pagination}`,
    sqlParams,
  );
  return {
    rows: result.rows.map((row) => decodeWatcherConfig(toWatcherConfigRow(row))),
    total: extractTotalCount(result.rows),
  };
}

export async function getWatcherConfig(
  client: DbClient,
  params: GetWatcherConfigParams,
): Promise<WatcherConfig | undefined> {
  const lookupById = params.id !== undefined;
  const sql = lookupById
    ? "SELECT * FROM watcher_configs WHERE id = $1"
    : "SELECT * FROM watcher_configs WHERE name = $1";
  const result: QueryResult = await client.query(
    sql,
    [lookupById ? params.id : params.name],
  );
  const [firstRow] = result.rows;
  return firstRow === undefined ? undefined : decodeWatcherConfig(toWatcherConfigRow(firstRow));
}
