import type { DbPool } from "@councilalerts/db";
import { formatErrorChain } from "@councilalerts/shared";
import { log } from "./runtime.js";
import { pollTick } from "./tick.js";

export { setCreateClientHook, resetCreateClientHook } from "./runtime.js";
export type { CreateClientHook } from "./runtime.js";
export { decodeLastRanAt, isFreshnessStale } from "./cadence.js";
export {
  POLL_TICK_CONCURRENCY,
  REAP_STUCK_THRESHOLD_MINUTES,
} from "./tuning.js";
export { pollTick, selectTickWatchers } from "./tick.js";
export type { PollTickOptions } from "./tick.js";

export interface DrainOutcome {
  readonly drained: boolean;
  readonly inFlightTickCount: number;
  readonly elapsedMs: number;
}

export interface PollerHandle {

  readonly stop: (drainTimeoutMs: number) => Promise<DrainOutcome>;
}

export function startPoller(
  pool: DbPool,
  intervalMs: number,
): PollerHandle {
  log("info", `Poller started with ${String(intervalMs)}ms interval`);
  const inflight = new Set<Promise<void>>();

  const shutdown = new AbortController();
  const handle = setInterval((): void => {
    const ticking = pollTick(pool, { shutdown: shutdown.signal });
    const tick: Promise<void> = ticking.catch((err: unknown): void => {
      const msg = formatErrorChain(err);
      log("error", `Poller tick failed: ${msg}`);
    });
    inflight.add(tick);

    void tick.finally((): void => {
      inflight.delete(tick);
    });
  }, intervalMs);
  return Object.freeze({
    stop: async (drainTimeoutMs: number): Promise<DrainOutcome> => {
      if (drainTimeoutMs <= 0) {
        throw new Error(
          `PollerHandle.stop: drainTimeoutMs must be positive, got ${String(drainTimeoutMs)}`,
        );
      }
      clearInterval(handle);
      shutdown.abort();
      const snapshot: readonly Promise<void>[] = [...inflight];
      const inFlightTickCount = snapshot.length;
      log(
        "info",
        `Poller stopped scheduling and interrupted its runs; draining ${String(inFlightTickCount)} in-flight tick(s) with ${String(drainTimeoutMs)}ms budget`,
      );
      const start = Date.now();

      const timerSlot: ReturnType<typeof setTimeout>[] = [];
      const drainFinished: Promise<boolean> = Promise.allSettled(snapshot).then(
        (): boolean => true,
      );
      const drainTimedOut: Promise<boolean> = new Promise<boolean>((resolve): void => {
        timerSlot.push(
          setTimeout((): void => {
            resolve(false);
          }, drainTimeoutMs),
        );
      });
      const drained = await Promise.race([drainFinished, drainTimedOut]);
      for (const timeoutHandle of timerSlot) {
        clearTimeout(timeoutHandle);
      }
      const elapsedMs = Date.now() - start;
      log(
        "info",
        drained
          ? `Poller drain complete after ${String(elapsedMs)}ms (${String(inFlightTickCount)} tick(s) finished)`
          : `Poller drain timed out after ${String(elapsedMs)}ms (${String(inFlightTickCount)} tick(s) abandoned)`,
      );
      return Object.freeze({
        drained,
        inFlightTickCount,
        elapsedMs,
      });
    },
  });
}
