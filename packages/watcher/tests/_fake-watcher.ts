import { JobStatus, SourceType, decodeErr, decodeOk } from "@councilalerts/shared";
import type { DecodeErr, DecodeOk, PaginatedQueryResult } from "@councilalerts/shared";
import { TEST_TENANT_ID } from "@councilalerts/db";
import type {
  WatcherClient,
  GetWatcherClient,
  GetWatcherClientForTenant,
} from "../src/hooks/index.js";
import type { WatcherConfig, WatcherRun } from "../src/types.js";

const DEFAULT_DATE = new Date("2026-01-01T00:00:00.000Z");

export const DEFAULT_CONFIG: WatcherConfig = {
  id: 1,
  tenantId: TEST_TENANT_ID,
  name: "test-watcher",
  sourceType: SourceType.GranicusStructural,
  sourceConfig: { granicusSubdomain: "irvine", viewId: 68 },
  pollIntervalMinutes: 5,
  actions: [{ type: "extract_pdf", config: { category: "irvine.council.minutes" } }],
  enabled: true,
  createdAt: DEFAULT_DATE,
  updatedAt: DEFAULT_DATE,
  lastReconciledAt: null,
  bootstrapMaxAgeDays: null,
  dispatchMaxPerRun: null,
  freshnessThresholdHours: null,
};

export const DEFAULT_RUN: WatcherRun = {
  id: 1,
  watcherId: 1,
  ranAt: DEFAULT_DATE,
  status: JobStatus.Completed,
  itemsFound: 3,
  itemsSucceeded: 1,
  itemsTerminallyFailed: 0,
  itemsSkipped: 0,
  itemsPending: 0,
  errorMessage: "",
  targetedPlatformKeys: null,
};

export interface FakeWatcherOptions {
  readonly configs?: readonly WatcherConfig[];
  readonly seenKeys?: ReadonlySet<string>;
  readonly runs?: readonly WatcherRun[];

  readonly onCompleteRun?: (
    params: Parameters<WatcherClient["completeRun"]>[0],
  ) => void;

  readonly onDeferRetry?: (
    params: Parameters<WatcherClient["deferRetry"]>[0],
  ) => void;
}

export function buildFakeWatcher(
  options?: FakeWatcherOptions,
): WatcherClient {
  const configs = [...(options?.configs ?? [DEFAULT_CONFIG])];
  const seenKeys = new Set(options?.seenKeys ?? []);

  const deferredKeys = new Set<string>();
  const runs = [...(options?.runs ?? [])];

  return {
    updateConfig: async (params): Promise<DecodeOk<WatcherConfig | undefined> | DecodeErr> => {
      const idx = configs.findIndex((c) => c.id === params.id);
      if (idx === -1) return decodeOk(undefined);
      const existing = configs[idx];
      if (existing === undefined) return decodeOk(undefined);

      const updated: WatcherConfig = {
        ...existing,
        enabled: params.enabled ?? existing.enabled,
        pollIntervalMinutes: params.pollIntervalMinutes ?? existing.pollIntervalMinutes,
        actions: params.actions ?? existing.actions,
        bootstrapMaxAgeDays:
          params.bootstrapMaxAgeDays === undefined
            ? existing.bootstrapMaxAgeDays
            : params.bootstrapMaxAgeDays,
        dispatchMaxPerRun:
          params.dispatchMaxPerRun === undefined
            ? existing.dispatchMaxPerRun
            : params.dispatchMaxPerRun,
        updatedAt: new Date(),
      };
      configs[idx] = updated;
      return decodeOk(updated);
    },

    deleteConfig: async (params): Promise<DecodeOk<boolean> | DecodeErr> => {
      const idx = configs.findIndex((c) => c.id === params.id);
      if (idx === -1) return decodeOk(false);
      configs.splice(idx, 1);
      return decodeOk(true);
    },

    listConfigs: async (params): Promise<DecodeOk<PaginatedQueryResult<WatcherConfig>> | DecodeErr> => {
      let filtered = configs;
      if (params.name !== undefined) {
        const lower = params.name.toLowerCase();
        filtered = configs.filter((c) => c.name.toLowerCase().includes(lower));
      }
      const slice = filtered.slice(params.offset, params.offset + params.limit);
      return decodeOk({ rows: slice, total: filtered.length });
    },

    getConfig: async (params): Promise<DecodeOk<WatcherConfig | undefined> | DecodeErr> => {
      if (params.id !== undefined) {
        return decodeOk(configs.find((c) => c.id === params.id));
      }
      return decodeOk(configs.find((c) => c.name === params.name));
    },

    getSeenKeys: async (_params): Promise<DecodeOk<ReadonlySet<string>> | DecodeErr> => {
      return decodeOk(new Set([...seenKeys, ...deferredKeys]));
    },

    hasSeenHistory: async (_params): Promise<DecodeOk<boolean> | DecodeErr> => {
      return decodeOk(seenKeys.size > 0);
    },

    markSeen: async (params): Promise<DecodeOk<void> | DecodeErr> => {
      seenKeys.add(params.itemKey);
      deferredKeys.delete(params.itemKey);
      return decodeOk(undefined);
    },

    deferRetry: async (params): Promise<DecodeOk<void> | DecodeErr> => {
      options?.onDeferRetry?.(params);
      deferredKeys.add(params.itemKey);
      return decodeOk(undefined);
    },

    claimRun: async (params): Promise<DecodeOk<WatcherRun | null> | DecodeErr> => {

      if (params.minIntervalMinutes > 0) {
        const cutoffMs =
          DEFAULT_DATE.getTime() - params.minIntervalMinutes * 60 * 1000;
        const recent = runs.find(
          (r) => r.watcherId === params.watcherId && r.ranAt.getTime() > cutoffMs,
        );
        if (recent !== undefined) {
          return decodeOk(null);
        }
      }
      const run: WatcherRun = {
        id: runs.length + 1,
        watcherId: params.watcherId,
        ranAt: DEFAULT_DATE,
        status: JobStatus.Processing,
        itemsFound: 0,
        itemsSucceeded: 0,
        itemsTerminallyFailed: 0,
        itemsSkipped: 0,
        itemsPending: 0,
        errorMessage: "",
        targetedPlatformKeys:
          params.targetedPlatformKeys === undefined
            ? null
            : Object.freeze([...params.targetedPlatformKeys]),
      };
      runs.push(run);
      return decodeOk(run);
    },

    completeRun: async (params): Promise<DecodeOk<WatcherRun> | DecodeErr> => {
      options?.onCompleteRun?.(params);
      const idx = runs.findIndex((r) => r.id === params.runId);
      if (idx === -1) {
        return decodeErr(
          `completeRun: no watcher_runs row with id=${String(params.runId)}`,
        );
      }
      const existing = runs[idx];
      if (existing === undefined) {
        return decodeErr(
          `completeRun: no watcher_runs row with id=${String(params.runId)}`,
        );
      }
      const updated: WatcherRun = {
        id: existing.id,
        watcherId: existing.watcherId,
        ranAt: existing.ranAt,
        status: params.status,
        itemsFound: params.itemsFound,
        itemsSucceeded: params.itemsSucceeded,
        itemsTerminallyFailed: params.itemsTerminallyFailed,
        itemsSkipped: params.itemsSkipped,
        itemsPending: params.itemsPending,
        errorMessage: params.errorMessage ?? "",
        targetedPlatformKeys: existing.targetedPlatformKeys,
      };
      runs[idx] = updated;
      return decodeOk(updated);
    },

    getRun: async (params): Promise<DecodeOk<WatcherRun | undefined> | DecodeErr> => {
      return decodeOk(runs.find((r) => r.id === params.runId));
    },

    listRuns: async (params): Promise<DecodeOk<PaginatedQueryResult<WatcherRun>> | DecodeErr> => {
      const filtered = runs.filter((r) => r.watcherId === params.watcherId);
      const slice = filtered.slice(params.offset, params.offset + params.limit);
      return decodeOk({ rows: slice, total: filtered.length });
    },
  };
}

export function failingWatcher<K extends keyof WatcherClient>(
  base: WatcherClient,
  method: K,
  error: string,
): WatcherClient {
  const overrides: Partial<WatcherClient> = {
    [method]: async () => decodeErr(error),
  };
  return { ...base, ...overrides };
}

export function buildFakeWatcherPair(
  options?: FakeWatcherOptions,
): {
  readonly client: WatcherClient;
  readonly getClient: GetWatcherClient;
  readonly getClientFor: GetWatcherClientForTenant;
  readonly clientForTenantIds: readonly string[];
} {
  const client = buildFakeWatcher(options);
  const clientForTenantIds: string[] = [];
  return {
    client,
    getClient: async (): Promise<WatcherClient> => client,
    getClientFor: async (tenantId: string): Promise<WatcherClient> => {
      clientForTenantIds.push(tenantId);
      return client;
    },
    clientForTenantIds,
  };
}
