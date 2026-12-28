import {
  JobStatus,
  requireDate,
  requireMember,
  requireNumber,
  requireString,
} from "@councilalerts/shared";

export interface RawWatcherRunRow {
  readonly id: unknown;
  readonly watcher_id: unknown;
  readonly ran_at: unknown;
  readonly status: unknown;
  readonly items_found: unknown;
  readonly items_succeeded: unknown;
  readonly items_terminally_failed: unknown;
  readonly items_skipped: unknown;
  readonly items_pending: unknown;
  readonly error_message: unknown;
  readonly targeted_platform_keys?: unknown;
}

export interface WatcherRun {
  readonly id: number;
  readonly watcherId: number;
  readonly ranAt: Date;
  readonly status: JobStatus;
  readonly itemsFound: number;

  readonly itemsSucceeded: number;

  readonly itemsTerminallyFailed: number;

  readonly itemsSkipped: number;

  readonly itemsPending: number;
  readonly errorMessage: string;

  readonly targetedPlatformKeys: readonly string[] | null;
}

function decodeTargetedPlatformKeys(raw: unknown): readonly string[] | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(
      "watcher_runs.targeted_platform_keys must be null or a non-empty string array",
    );
  }
  const keys: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string" || entry.length === 0) {
      throw new Error(
        "watcher_runs.targeted_platform_keys entries must be non-empty strings",
      );
    }
    keys.push(entry);
  }
  return Object.freeze(keys);
}

export function decodeWatcherRun(row: RawWatcherRunRow): WatcherRun {
  const errorMsg = row.error_message;
  const statusStr = requireString(row.status, "watcher_runs.status");
  return {
    id: requireNumber(row.id, "watcher_runs.id"),
    watcherId: requireNumber(row.watcher_id, "watcher_runs.watcher_id"),
    ranAt: requireDate(row.ran_at, "watcher_runs.ran_at"),
    status: requireMember(statusStr, "watcher_runs.status", JobStatus),
    itemsFound: requireNumber(row.items_found, "watcher_runs.items_found"),
    itemsSucceeded: requireNumber(
      row.items_succeeded,
      "watcher_runs.items_succeeded",
    ),
    itemsTerminallyFailed: requireNumber(
      row.items_terminally_failed,
      "watcher_runs.items_terminally_failed",
    ),
    itemsSkipped: requireNumber(
      row.items_skipped,
      "watcher_runs.items_skipped",
    ),
    itemsPending: requireNumber(
      row.items_pending,
      "watcher_runs.items_pending",
    ),
    errorMessage: typeof errorMsg === "string" ? errorMsg : "",
    targetedPlatformKeys: decodeTargetedPlatformKeys(
      row.targeted_platform_keys,
    ),
  };
}

export function encodeWatcherRunCompleteUpdate(completion: {
  readonly status: JobStatus.Completed | JobStatus.Failed;
  readonly itemsFound: number;
  readonly itemsSucceeded: number;
  readonly itemsTerminallyFailed: number;
  readonly itemsSkipped: number;
  readonly itemsPending: number;
  readonly errorMessage?: string;
}): readonly unknown[] {
  return [
    completion.status,
    completion.itemsFound,
    completion.itemsSucceeded,
    completion.itemsTerminallyFailed,
    completion.itemsSkipped,
    completion.errorMessage ?? "",
    completion.itemsPending,
  ];
}
