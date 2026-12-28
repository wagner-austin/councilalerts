import type { DbPool } from "@councilalerts/db";
import { createStructuredLogger } from "@councilalerts/shared";
import { createRealWatcherClient } from "../hooks/index.js";
import type { WatcherClient } from "../hooks/index.js";

export const log = createStructuredLogger("watcher");

export interface CreateClientHook {
  (pool: DbPool, tenantId: string): WatcherClient;
}

let _createClientHook: CreateClientHook = createRealWatcherClient;

export function setCreateClientHook(fn: CreateClientHook): void {
  _createClientHook = fn;
}

export function resetCreateClientHook(): void {
  _createClientHook = createRealWatcherClient;
}

export function getCreateClientHook(): CreateClientHook {
  return _createClientHook;
}
