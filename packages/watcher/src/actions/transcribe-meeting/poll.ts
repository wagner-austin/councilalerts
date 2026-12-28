import {
  isPoisonPillError,
  TranscribeJobStatus,
} from "@councilalerts/shared";
import { playsSameRecording } from "../../clients/granicus/media-player-parse.js";
import type { TranscriberClient } from "@councilalerts/civic-sources";
import { readJobStatus } from "../job-status.js";
import type {
  ActionClock,
  ItemFailed,
  ItemPending,
  ItemSucceeded,
} from "../types/index.js";
import {
  PollWaitState,
  startPollDeadline,
} from "../extract-poll-deadline.js";
import {
  POLL_INTERVAL_MS,
  TRANSCRIBE_POLL_BUDGETS,
} from "./types.js";

export async function _pollJobToTerminal(
  jobId: string,
  source: string,
  tenantId: string,
  client: TranscriberClient,
  clock: ActionClock,
): Promise<ItemSucceeded | ItemFailed | ItemPending> {
  const deadline = startPollDeadline(jobId, clock, TRANSCRIBE_POLL_BUDGETS);
  for (;;) {
    const read = await readJobStatus(jobId, tenantId, client);
    if (!read.ok) {
      return read;
    }
    const response = read.job;
    if (response.status === "completed") {
      return { ok: true };
    }
    if (
      response.status !== TranscribeJobStatus.Queued &&
      response.status !== TranscribeJobStatus.Processing &&
      !playsSameRecording(response.source, source)
    ) {
      return {
        ok: false,
        terminal: false,
        error:
          `job ${jobId} settled ${response.status} at ${response.source}, another recording ` +
          `than the ${source} this item submitted, which the next poll submits: ${response.error}`,
      };
    }
    if (response.status === "failed") {

      const poisoned = isPoisonPillError(response.error);
      return {
        ok: false,
        terminal: poisoned,
        error: poisoned
          ? `job ${jobId} exhausted its retry budget and will not be ` +
            `re-dispatched: ${response.error}`
          : `job ${jobId} failed: ${response.error}`,
      };
    }
    if (response.status === "completed_empty") {

      return {
        ok: false,
        terminal: true,
        error: `job ${jobId} completed with zero segments: ${response.error}`,
      };
    }
    if (response.status === "completed_no_audio") {

      return {
        ok: false,
        terminal: true,
        error: `job ${jobId} completed with no audio in source — upstream recording not yet available`,
      };
    }
    if (response.status === "failed_unfetchable") {

      return {
        ok: false,
        terminal: true,
        error: `job ${jobId} cannot fetch its recording: ${response.error}`,
      };
    }

    const stop = deadline.observe(
      response.status === "queued" ? PollWaitState.Queued : PollWaitState.Processing,
    );
    if (stop !== undefined) {
      return stop;
    }
    await clock.sleep(POLL_INTERVAL_MS);
  }
}
