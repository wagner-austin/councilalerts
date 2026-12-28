import {
  parseJsonbObject,
  requireDate,
  requireNumber,
  requireString,
  requireUuid,
} from "@councilalerts/shared";

import type { WatcherAction } from "./watcher-action.js";
import { decodeWatcherActions } from "./watcher-action.js";

export interface RawWatcherConfigRow {
  readonly id: unknown;
  readonly tenant_id: unknown;
  readonly name: unknown;
  readonly source_type: unknown;
  readonly source_config: unknown;
  readonly poll_interval_minutes: unknown;
  readonly actions: unknown;
  readonly enabled: unknown;
  readonly created_at: unknown;
  readonly updated_at: unknown;
  readonly last_reconciled_at: unknown;
  readonly bootstrap_max_age_days: unknown;
  readonly dispatch_max_per_run: unknown;
  readonly freshness_threshold_hours: unknown;
}

export interface WatcherConfig {
  readonly id: number;
  readonly tenantId: string;
  readonly name: string;
  readonly sourceType: string;
  readonly sourceConfig: Record<string, unknown>;
  readonly pollIntervalMinutes: number;
  readonly actions: readonly WatcherAction[];
  readonly enabled: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  readonly lastReconciledAt: Date | null;

  readonly bootstrapMaxAgeDays: number | null;

  readonly dispatchMaxPerRun: number | null;

  readonly freshnessThresholdHours: number | null;
}

export function decodeWatcherConfig(row: RawWatcherConfigRow): WatcherConfig {
  const enabled = row.enabled;
  if (typeof enabled !== "boolean") {
    throw new Error("watcher_configs.enabled must be boolean");
  }
  const lastReconciledRaw = row.last_reconciled_at;
  const bootstrapRaw = row.bootstrap_max_age_days;
  const dispatchCapRaw = row.dispatch_max_per_run;
  const freshnessRaw = row.freshness_threshold_hours;
  return {
    id: requireNumber(row.id, "watcher_configs.id"),
    tenantId: requireUuid(row.tenant_id, "watcher_configs.tenant_id"),
    name: requireString(row.name, "watcher_configs.name"),
    sourceType: requireString(row.source_type, "watcher_configs.source_type"),
    sourceConfig: parseJsonbObject(row.source_config),
    pollIntervalMinutes: requireNumber(
      row.poll_interval_minutes,
      "watcher_configs.poll_interval_minutes",
    ),
    actions: decodeWatcherActions(row.actions, "watcher_configs.actions"),
    enabled,
    createdAt: requireDate(row.created_at, "watcher_configs.created_at"),
    updatedAt: requireDate(row.updated_at, "watcher_configs.updated_at"),
    lastReconciledAt:
      lastReconciledRaw === null
        ? null
        : requireDate(
          lastReconciledRaw,
          "watcher_configs.last_reconciled_at",
        ),
    bootstrapMaxAgeDays:
      bootstrapRaw === null
        ? null
        : requireNumber(
          bootstrapRaw,
          "watcher_configs.bootstrap_max_age_days",
        ),
    dispatchMaxPerRun:
      dispatchCapRaw === null
        ? null
        : requireNumber(
          dispatchCapRaw,
          "watcher_configs.dispatch_max_per_run",
        ),
    freshnessThresholdHours:
      freshnessRaw === null
        ? null
        : requireNumber(
          freshnessRaw,
          "watcher_configs.freshness_threshold_hours",
        ),
  };
}
