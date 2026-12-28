import { ExtractJobStatus } from "@councilalerts/shared";

import type {
  ActionClock,
  ItemFailed,
  ItemPending,
} from "./types/index.js";

export const EXTRACT_POLL_INTERVAL_MS = 2000;

export const EXTRACT_PROCESSING_TIMEOUT_MS = 1_800_000;

export const QUEUED_WAIT_MS = 120_000;

export enum PollWaitState {

  Queued = "queued",

  Processing = "processing",

  Parked = "parked",
}

export interface PollDeadlineBudgets {

  readonly processingTimeoutMs: number;

  readonly queuedWaitMs: number;
}

export const EXTRACT_POLL_BUDGETS: PollDeadlineBudgets = Object.freeze({
  processingTimeoutMs: EXTRACT_PROCESSING_TIMEOUT_MS,
  queuedWaitMs: QUEUED_WAIT_MS,
});

export function extractWaitStateOf(
  status: ExtractJobStatus.Queued | ExtractJobStatus.Processing | ExtractJobStatus.Parked,
): PollWaitState {
  if (status === ExtractJobStatus.Parked) return PollWaitState.Parked;
  if (status === ExtractJobStatus.Queued) return PollWaitState.Queued;
  return PollWaitState.Processing;
}

export interface PollDeadline {

  readonly observe: (state: PollWaitState) => ItemFailed | ItemPending | undefined;
}

export function startPollDeadline(
  jobId: string,
  clock: ActionClock,
  budgets: PollDeadlineBudgets,
): PollDeadline {
  const processingTimeoutMs = clock.pollTimeoutMs ?? budgets.processingTimeoutMs;
  const queuedWaitMs = clock.queuedWaitMs ?? budgets.queuedWaitMs;
  const start = clock.nowMs();
  let processingSince: number | undefined;
  return {
    observe: (state): ItemFailed | ItemPending | undefined => {
      const now = clock.nowMs();
      if (state === PollWaitState.Parked) {
        return { ok: false, pending: true, jobId, queuedMs: now - start };
      }
      if (state === PollWaitState.Queued) {
        if (now - start < queuedWaitMs) return undefined;
        return { ok: false, pending: true, jobId, queuedMs: now - start };
      }
      processingSince ??= now;
      if (now - processingSince < processingTimeoutMs) return undefined;
      return {
        ok: false,
        terminal: false,
        error: `polling timeout for job ${jobId} after ${String(now - processingSince)}ms processing`,
      };
    },
  };
}
