import {
  createStructuredLogger,
} from "@councilalerts/shared";

export const log = createStructuredLogger("watcher");

export const DEFAULT_POLL_INTERVAL_MS = 5 * 60 * 1000;

export const POLLER_DRAIN_TIMEOUT_MS = 10 * 1000;
