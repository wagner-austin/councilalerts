import type { RawWatcherConfigRow } from "../types/watcher-config.js";
import type { RawWatcherRunRow } from "../types/watcher-run.js";

export function toWatcherConfigRow(row: Record<string, unknown>): RawWatcherConfigRow {
  return {
    id: row["id"],
    tenant_id: row["tenant_id"],
    name: row["name"],
    source_type: row["source_type"],
    source_config: row["source_config"],
    poll_interval_minutes: row["poll_interval_minutes"],
    actions: row["actions"],
    enabled: row["enabled"],
    created_at: row["created_at"],
    updated_at: row["updated_at"],
    last_reconciled_at: row["last_reconciled_at"] ?? null,
    bootstrap_max_age_days: row["bootstrap_max_age_days"] ?? null,
    dispatch_max_per_run: row["dispatch_max_per_run"] ?? null,
    freshness_threshold_hours: row["freshness_threshold_hours"] ?? null,
  };
}

export function toWatcherRunRow(row: Record<string, unknown>): RawWatcherRunRow {
  return {
    id: row["id"],
    watcher_id: row["watcher_id"],
    ran_at: row["ran_at"],
    status: row["status"],
    items_found: row["items_found"],
    items_succeeded: row["items_succeeded"],
    items_terminally_failed: row["items_terminally_failed"],
    items_skipped: row["items_skipped"],
    items_pending: row["items_pending"],
    error_message: row["error_message"],
    targeted_platform_keys: row["targeted_platform_keys"] ?? null,
  };
}
