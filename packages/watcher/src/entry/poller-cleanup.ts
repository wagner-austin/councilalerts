import type {
  PollerHandle,
} from "../poller/index.js";
import {
  POLLER_DRAIN_TIMEOUT_MS,
  log,
} from "./runtime.js";

export async function runPollerCleanup(
  pollerHandle: PollerHandle | undefined,
): Promise<void> {
  if (pollerHandle === undefined) {
    log("info", "Background poller cleanup: not started, nothing to stop");
    return;
  }
  const outcome = await pollerHandle.stop(POLLER_DRAIN_TIMEOUT_MS);
  log(
    "info",
    `Background poller stopped (drained=${String(outcome.drained)}, inFlightTickCount=${String(outcome.inFlightTickCount)}, elapsedMs=${String(outcome.elapsedMs)})`,
  );
}
