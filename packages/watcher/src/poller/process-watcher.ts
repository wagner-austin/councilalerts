import type { DbPool } from "@councilalerts/db";
import { JobStatus, runWithTenantAsync } from "@councilalerts/shared";
import type { WatcherConfig } from "@councilalerts/db";
import {
  RunFailureClass,
  describeDroppedTestMeetings,
  recordOutcome,
  runOutcome,
  runWatcher,
} from "../runner/index.js";
import type { RunCounts } from "../runner/index.js";
import { WatcherRunPriority } from "../actions/extract-pdf/index.js";
import { getParserContext, getActionContext } from "../contexts.js";
import { getCreateClientHook, log } from "./runtime.js";

function logCounts(name: string, counts: RunCounts): void {
  if (counts.itemsSucceeded > 0) {
    log(
      "info",
      `Watcher ${name}: ${String(counts.itemsSucceeded)} new items processed (` +
        `${String(counts.itemsTerminallyFailed)} terminally failed)`,
    );
  }
  if (counts.itemsSkipped > 0) {

    log(
      "info",
      `Watcher ${name}: ${String(counts.itemsSkipped)} candidate(s) skipped ` +
        `by bootstrap filters (age window / dispatch cap)`,
    );
  }
  if (counts.itemsPending > 0) {

    log(
      "info",
      `Watcher ${name}: ${String(counts.itemsPending)} item(s) pending in the ` +
        `extraction queue (resubmitted next poll, same job)`,
    );
  }
}

export async function processWatcher(
  pool: DbPool,
  watcher: WatcherConfig,
  shutdown?: AbortSignal,
): Promise<void> {
  await runWithTenantAsync(watcher.tenantId, async () => {
    const client = getCreateClientHook()(pool, watcher.tenantId);

    const claimResult = await client.claimRun({
      watcherId: watcher.id,
      minIntervalMinutes: watcher.pollIntervalMinutes,
    });
    if (!claimResult.ok) {
      log(
        "error",
        `Watcher ${watcher.name}: claimRun failed: ${claimResult.error}`,
      );
      return;
    }
    if (claimResult.value === null) {
      return;
    }
    const startedRun = claimResult.value;
    const outcome = await runOutcome(
      () => runWatcher(
        watcher,
        client,
        getParserContext(),
        getActionContext(),
        { dryRun: false, runId: startedRun.id, priority: WatcherRunPriority.Scheduled },
      ),
      shutdown,
    );
    if (outcome.status === JobStatus.Completed) {
      const droppedTests = describeDroppedTestMeetings(watcher.name, outcome.testMeetings);
      if (droppedTests !== null) log("info", droppedTests);
    } else if (outcome.failureClass === RunFailureClass.Defect) {
      log("error", `Watcher ${watcher.name} failed: ${outcome.errorMessage}`);
    } else {
      log("info", `Watcher ${watcher.name}: run ${String(startedRun.id)} ${outcome.errorMessage}`);
    }
    const recorded = await recordOutcome(client, startedRun.id, outcome);
    if (!recorded.ok) {
      log(
        "error",
        `Watcher ${watcher.name}: completeRun failed: ${recorded.error}`,
      );
      return;
    }
    if (outcome.status === JobStatus.Completed) {
      logCounts(watcher.name, outcome.counts);
    }
  });
}
