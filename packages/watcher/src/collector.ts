import { readFile, readdir } from "node:fs/promises";
import {
  createRealExtractClient,
  createRealTranscriberClient,
  SOURCE_REGISTRY,
} from "@councilalerts/civic-sources";
import {
  assertSchemaFeatures,
  closePool,
  createPgPool,
  getPool,
  reclaimAbandonedWatcherRuns,
  setHooks,
} from "@councilalerts/db";
import {
  createInFlightLimiter,
  JURISDICTION_TIME_ZONES,
} from "@councilalerts/shared";
import { createAgendaOcr } from "./agenda-ocr.js";
import { registerBuiltinActions, registerBuiltinParsers } from "./builtins.js";
import { setActionContext, setParserContext } from "./contexts.js";
import { buildProductionClock } from "./entry/clock.js";
import { runPollerCleanup } from "./entry/poller-cleanup.js";
import { DEFAULT_POLL_INTERVAL_MS, log } from "./entry/runtime.js";
import { SCHEMA_FEATURES } from "./entry/schema-features.js";
import { createInternalApiHttpClient, createWatcherHttpClient } from "./http.js";
import { decodeInternalApiMaxInFlight } from "./internal-api.js";
import { createLocalExtractClient } from "./local-extract-client.js";
import { createNoopOcrClient } from "./noop-ocr-client.js";
import { createNoopTranscriberClient } from "./noop-transcribe-client.js";
import { setAgendaOcr } from "./parsers/agenda-pdf/ocr-pages.js";
import { pollTick, startPoller, type PollerHandle } from "./poller/index.js";
import {
  decodeOutboundRateLimitConfig,
  initOutboundRateLimiter,
} from "./rate-limit.js";

export interface CollectorHandle {
  readonly stop: () => Promise<void>;
}

export async function initializeCollector(
  env: Readonly<Record<string, string | undefined>>,
  reclaimScope: string | null = null,
): Promise<void> {
  setHooks({
    createPool: createPgPool,
    readFile: (path: string) => readFile(path, "utf8"),
    readDir: (path: string) => readdir(path),
  });
  await assertSchemaFeatures(SCHEMA_FEATURES);
  const reclaimedIds = await reclaimAbandonedWatcherRuns(
    getPool(),
    "startup_reclaim_abandoned_runs",
    reclaimScope,
  );
  if (reclaimedIds.length > 0) {
    log(
      "info",
      `Reclaimed ${String(reclaimedIds.length)} abandoned watcher_runs row(s): ids=[${reclaimedIds.join(",")}]`,
    );
  }

  registerBuiltinParsers();
  registerBuiltinActions();

  const rateLimitConfig = decodeOutboundRateLimitConfig(
    (key: string): string | undefined => env[key],
  );
  if (rateLimitConfig !== undefined) {
    initOutboundRateLimiter(rateLimitConfig);
  }

  const httpClient = createWatcherHttpClient();
  const apiKey = env["COLLECTOR_API_KEY"] ?? "";
  const extractApiUrl = env["EXTRACT_API_URL"]?.trim();
  const transcribeApiUrl = env["TRANSCRIBE_API_URL"]?.trim();
  const needsInternalApi =
    (extractApiUrl !== undefined && extractApiUrl.length > 0) ||
    (transcribeApiUrl !== undefined && transcribeApiUrl.length > 0);
  const internalApiHttpClient = needsInternalApi
    ? createInternalApiHttpClient(
        createInFlightLimiter(
          decodeInternalApiMaxInFlight(
            (key: string): string | undefined =>
              env[key] ?? (key === "WATCHER_INTERNAL_API_MAX_IN_FLIGHT" ? "4" : undefined),
          ),
        ),
      )
    : undefined;

  const extractClient =
    extractApiUrl !== undefined && extractApiUrl.length > 0 && internalApiHttpClient !== undefined
      ? createRealExtractClient(extractApiUrl, apiKey, internalApiHttpClient)
      : createLocalExtractClient(httpClient, getPool(), {
          info: (msg) => log("info", msg),
          warn: (msg) => log("warn", msg),
        });

  const transcribeClient =
    transcribeApiUrl !== undefined && transcribeApiUrl.length > 0 && internalApiHttpClient !== undefined
      ? createRealTranscriberClient(transcribeApiUrl, apiKey, internalApiHttpClient)
      : createNoopTranscriberClient({ info: (msg) => log("info", msg) });

  const extractOcrUrl = env["EXTRACT_OCR_URL"]?.trim();
  const agendaOcr =
    extractOcrUrl !== undefined && extractOcrUrl.length > 0
      ? createAgendaOcr(
          {
            DOC_EXTRACT_OCR_URL: extractOcrUrl,
            DOC_EXTRACT_OCR_API_KEY: env["EXTRACT_OCR_API_KEY"] ?? apiKey,
          },
          getPool(),
        )
      : createNoopOcrClient({ info: (msg) => log("info", msg) });

  const clock = buildProductionClock();
  setParserContext({ httpClient, wafFiles: extractClient, nowMs: clock.nowMs });
  setAgendaOcr(agendaOcr);
  setActionContext({
    httpClient,
    extractClient,
    transcribeClient,
    clock,
    pool: getPool(),
    sourceRegistry: SOURCE_REGISTRY,
    jurisdictionTimeZones: JURISDICTION_TIME_ZONES,
  });
}

export async function runCollectorOnce(
  env: Readonly<Record<string, string | undefined>>,
  tenantFilter?: string,
): Promise<void> {
  await initializeCollector(env, tenantFilter ?? null);
  try {
    await pollTick(getPool(), tenantFilter !== undefined ? { tenantFilter } : {});
  } finally {
    await closePool();
  }
}

export async function startCollectorDaemon(
  env: Readonly<Record<string, string | undefined>>,
): Promise<CollectorHandle> {
  await initializeCollector(env, null);
  const rawInterval = env["POLL_INTERVAL_MS"];
  const intervalMs =
    rawInterval !== undefined && /^\d+$/u.test(rawInterval)
      ? Number(rawInterval)
      : DEFAULT_POLL_INTERVAL_MS;
  const poller: PollerHandle = startPoller(getPool(), intervalMs);
  log("info", `Collector polling every ${String(intervalMs)} ms`);
  return {
    stop: async () => {
      await runPollerCleanup(poller);
      await closePool();
    },
  };
}
