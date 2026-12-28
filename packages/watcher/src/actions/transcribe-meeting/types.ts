import { isNoticePosting } from "@councilalerts/civic-sources";
import {
  QUEUED_WAIT_MS,
  type PollDeadlineBudgets,
} from "../extract-poll-deadline.js";

export interface AudioJobSubmitted {
  readonly ok: true;
  readonly jobId: string;

  readonly source: string;
}

export const NON_TRANSCRIBABLE_TITLE_PATTERN: RegExp =
  /\bCANCEL(?:LED|ED|LATION)?\b|\bNOTICE\s+OF\s+CONTINUANCE\b|\bPOSTPONED\b/i;

export function isNonTranscribableTitle(title: string): boolean {
  return NON_TRANSCRIBABLE_TITLE_PATTERN.test(title) || isNoticePosting(title);
}

export const POLL_INTERVAL_MS = 30_000;

export const PROCESSING_TIMEOUT_MS = 14_400_000;

export const TRANSCRIBE_POLL_BUDGETS: PollDeadlineBudgets = Object.freeze({
  processingTimeoutMs: PROCESSING_TIMEOUT_MS,
  queuedWaitMs: QUEUED_WAIT_MS,
});
