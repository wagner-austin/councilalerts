import type { DecodeErr, DecodeOk, PaginatedQueryResult } from "@councilalerts/shared";
import type { DbPool } from "@councilalerts/db";
import {
  claimWatcherRun,
  completeWatcherRun,
  deferWatcherItemRetry,
  deleteWatcherConfig,
  getWatcherConfig,
  getWatcherRun,
  getWatcherSeenKeys,
  hasWatcherSeenHistory,
  listWatcherConfigs,
  listWatcherRuns,
  markWatcherItemSeen,
  updateWatcherConfig,
  withTenantTransaction,
} from "@councilalerts/db";
import type { WatcherConfig, WatcherRun } from "../types.js";
import type { WatcherClient } from "./types.js";

export function createRealWatcherClient(
  pool: DbPool,
  tenantId: string,
): WatcherClient {
  return {
    updateConfig: (params): Promise<DecodeOk<WatcherConfig | undefined> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        updateWatcherConfig(client, params),
      ),
    deleteConfig: (params): Promise<DecodeOk<boolean> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        deleteWatcherConfig(client, params.id),
      ),
    listConfigs: (params): Promise<DecodeOk<PaginatedQueryResult<WatcherConfig>> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        listWatcherConfigs(client, params),
      ),
    getConfig: (params): Promise<DecodeOk<WatcherConfig | undefined> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        getWatcherConfig(client, params),
      ),
    hasSeenHistory: (params): Promise<DecodeOk<boolean> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        hasWatcherSeenHistory(client, params.watcherId),
      ),
    getSeenKeys: (params): Promise<DecodeOk<ReadonlySet<string>> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        getWatcherSeenKeys(client, params.watcherId),
      ),
    markSeen: (params): Promise<DecodeOk<void> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        markWatcherItemSeen(client, params),
      ),
    deferRetry: (params): Promise<DecodeOk<void> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        deferWatcherItemRetry(client, params),
      ),
    claimRun: (params): Promise<DecodeOk<WatcherRun | null> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        claimWatcherRun(
          client,
          tenantId,
          params.watcherId,
          params.minIntervalMinutes,
          params.targetedPlatformKeys,
        ),
      ),
    completeRun: (params): Promise<DecodeOk<WatcherRun> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        completeWatcherRun(client, params),
      ),
    getRun: (params): Promise<DecodeOk<WatcherRun | undefined> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        getWatcherRun(client, params.runId),
      ),
    listRuns: (params): Promise<DecodeOk<PaginatedQueryResult<WatcherRun>> | DecodeErr> =>
      withTenantTransaction(pool, tenantId, (client) =>
        listWatcherRuns(client, params.watcherId, params.offset, params.limit),
      ),
  };
}
