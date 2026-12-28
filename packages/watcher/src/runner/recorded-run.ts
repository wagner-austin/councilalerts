import type { ParsedMeeting, SourceObservation } from "@councilalerts/civic-sources";
import { JobStatus, formatErrorChain } from "@councilalerts/shared";
import type { WatcherClient } from "../hooks/index.js";
import { RunFailureClass } from "./failure-class.js";
import { formatRunFailures } from "./failure-format.js";
import type { RunReport } from "./types.js";
import { INTERRUPTED, untilShutdown } from "./until-shutdown.js";

export const INTERRUPTED_MESSAGE =
  "interrupted by shutdown: the watcher stopped before this run finished; the next poll runs it again";

export interface RunCounts {
  readonly itemsFound: number;
  readonly itemsSucceeded: number;
  readonly itemsTerminallyFailed: number;
  readonly itemsSkipped: number;
  readonly itemsPending: number;
}

export interface CompletedRun {
  readonly status: JobStatus.Completed;
  readonly counts: RunCounts;

  readonly failures: string;

  readonly sourceObservation: SourceObservation | undefined;

  readonly testMeetings: readonly ParsedMeeting[];
}

export interface FailedRun {
  readonly status: JobStatus.Failed;
  readonly failureClass: RunFailureClass;
  readonly errorMessage: string;
}

export type RunOutcome = CompletedRun | FailedRun;

const NOTHING_COUNTED: RunCounts = Object.freeze({
  itemsFound: 0,
  itemsSucceeded: 0,
  itemsTerminallyFailed: 0,
  itemsSkipped: 0,
  itemsPending: 0,
});

export async function runOutcome(
  start: () => Promise<RunReport>,
  shutdown?: AbortSignal,
): Promise<RunOutcome> {
  try {
    const report = await untilShutdown(start(), shutdown);
    if (report === INTERRUPTED) {
      return {
        status: JobStatus.Failed,
        failureClass: RunFailureClass.ContainerReclaim,
        errorMessage: INTERRUPTED_MESSAGE,
      };
    }
    return {
      status: JobStatus.Completed,
      counts: {

        itemsFound: report.fetchKind === "meetings"
          ? report.meetings.length
          : report.items.length,
        itemsSucceeded: report.itemsSucceeded,
        itemsTerminallyFailed: report.itemsTerminallyFailed,
        itemsSkipped: report.itemsSkipped,
        itemsPending: report.itemsPending,
      },
      failures: formatRunFailures(
        report.itemFailures,
        report.meetingFailures,
        report.unresolvedMeetings,
      ),
      sourceObservation: report.sourceObservation,
      testMeetings: report.testMeetings,
    };
  } catch (err: unknown) {
    return {
      status: JobStatus.Failed,
      failureClass: RunFailureClass.Defect,
      errorMessage: formatErrorChain(err),
    };
  }
}

export async function recordOutcome(
  client: Pick<WatcherClient, "completeRun">,
  runId: number,
  outcome: RunOutcome,
): ReturnType<WatcherClient["completeRun"]> {
  if (outcome.status === JobStatus.Failed) {
    return await client.completeRun({
      runId,
      status: outcome.status,
      ...NOTHING_COUNTED,
      errorMessage: outcome.errorMessage,
      failureClass: outcome.failureClass,
    });
  }
  return await client.completeRun({
    runId,
    status: outcome.status,
    ...outcome.counts,
    ...(outcome.failures.length > 0 ? { errorMessage: outcome.failures } : {}),
    ...(outcome.sourceObservation === undefined
      ? {}
      : { sourceObservation: outcome.sourceObservation }),
  });
}
