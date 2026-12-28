import type { ExtractClient } from "@councilalerts/civic-sources";
import {
  ExtractFailureClass,
  classifyExtractFailure,
} from "@councilalerts/shared";
import type {
  ActionClock,
  ItemPending,
  ItemSucceeded,
} from "../types/index.js";
import {
  EXTRACT_POLL_BUDGETS,
  EXTRACT_POLL_INTERVAL_MS,
  extractWaitStateOf,
  startPollDeadline,
} from "../extract-poll-deadline.js";
import { readJobStatus } from "../job-status.js";
import type {
  PolledFailure,
} from "./types.js";

export async function _pollJobToTerminal(
  jobId: string,
  tenantId: string,
  client: ExtractClient,
  clock: ActionClock,
): Promise<ItemSucceeded | PolledFailure | ItemPending> {
  const intervalMs = clock.pollIntervalMs ?? EXTRACT_POLL_INTERVAL_MS;
  const deadline = startPollDeadline(jobId, clock, EXTRACT_POLL_BUDGETS);
  for (;;) {
    const read = await readJobStatus(jobId, tenantId, client);
    if (!read.ok) {
      return { ...read, upstreamGone: false };
    }
    const response = read.job;
    if (response.status === "completed") {
      return { ok: true };
    }
    if (response.status === "failed") {
      return _classifyFailedJob(jobId, response.error);
    }
    if (response.status === "completed_empty") {

      return {
        ok: false,
        terminal: true,
        upstreamGone: false,
        error: `job ${jobId} completed with zero content: ${response.error}`,
      };
    }
    const stop = deadline.observe(extractWaitStateOf(response.status));
    if (stop !== undefined) {
      return "pending" in stop ? stop : { ...stop, upstreamGone: false };
    }
    await clock.sleep(intervalMs);
  }
}

function _classifyFailedJob(jobId: string, error: string): PolledFailure {
  const failureClass = classifyExtractFailure(error);
  switch (failureClass) {
    case ExtractFailureClass.PoisonPill:
      return {
        ok: false,
        terminal: true,
        upstreamGone: false,
        error:
          `job ${jobId} exhausted its retry budget and will not be ` +
          `re-dispatched: ${error}`,
      };
    case ExtractFailureClass.DownloadTooLarge:
    case ExtractFailureClass.UnsupportedFormat:
      return {
        ok: false,
        terminal: true,
        upstreamGone: false,
        error: `job ${jobId} refused the document and will not be re-dispatched: ${error}`,
      };
    case ExtractFailureClass.UpstreamGone:
      return {
        ok: false,
        terminal: true,
        upstreamGone: true,
        error: `job ${jobId} found the document withdrawn at its source: ${error}`,
      };
    case ExtractFailureClass.Transient:
      return {
        ok: false,
        terminal: false,
        upstreamGone: false,
        error: `job ${jobId} failed: ${error}`,
      };
  }
}
