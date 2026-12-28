import pg from "pg";
import {
  createRealExtractClient,
  createRealTranscriberClient,
  SOURCE_REGISTRY,
  type ExtractClient,
  type RegisteredBody,
  type TranscriberClient,
} from "@councilalerts/civic-sources";
import type { DbPool } from "@councilalerts/db";
import {
  createRealHttpClient,
  JURISDICTION_TIME_ZONES,
  type DecodeErr,
  type DecodeOk,
  type HttpClient,
  type JurisdictionTimeZone,
} from "@councilalerts/shared";
import type { ActionClock, ActionContext } from "../src/actions/types/index.js";
import type { ParserContext } from "../src/parsers/registry.js";

export const TEST_TENANT_ID = "00000000-0000-0000-0000-000000000001";

const _EMPTY_KNOWN_KEYS: ReadonlySet<string> = Object.freeze(new Set<string>());

async function _defaultGetKnownPlatformKeys(
  _jurisdiction: string,
  _bodySlug: string,
): Promise<ReadonlySet<string>> {
  return _EMPTY_KNOWN_KEYS;
}

async function _defaultGetPlatformKeysAwaitingMinutes(
  _jurisdiction: string,
  _bodySlug: string,
): Promise<ReadonlySet<string>> {
  return _EMPTY_KNOWN_KEYS;
}

async function _defaultGetHeldMinutesUrls(
  _jurisdiction: string,
  _bodySlug: string,
): Promise<ReadonlyMap<string, string>> {
  return new Map();
}

async function _defaultGetHeldRecordingUrls(
  _jurisdiction: string,
  _bodySlug: string,
): Promise<ReadonlyMap<string, string>> {
  return new Map();
}

async function _defaultRecordingCountDue(): Promise<boolean> {
  return false;
}

async function _defaultGetWholeRenderRefusals(
  _urls: readonly string[],
): Promise<ReadonlySet<string>> {
  return _EMPTY_KNOWN_KEYS;
}

export interface BuildParserContextOptions {
  readonly httpClient?: HttpClient;
  readonly getKnownPlatformKeys?: ParserContext["getKnownPlatformKeys"];
  readonly getPlatformKeysAwaitingMinutes?: ParserContext["getPlatformKeysAwaitingMinutes"];
  readonly getHeldMinutesUrls?: ParserContext["getHeldMinutesUrls"];
  readonly getHeldRecordingUrls?: ParserContext["getHeldRecordingUrls"];
  readonly recordingCountDue?: ParserContext["recordingCountDue"];
  readonly getWholeRenderRefusals?: ParserContext["getWholeRenderRefusals"];
  readonly archiveFloorDate?: string;
  readonly scheduledHorizon?: ParserContext["scheduledHorizon"];
  readonly ingestionTier?: ParserContext["ingestionTier"];
  readonly reportObservedListingKeys?: ParserContext["reportObservedListingKeys"];
  readonly wafFiles?: ParserContext["wafFiles"];
  readonly nowMs?: ParserContext["nowMs"];
}

const _UNWIRED_WAF_FILES: ParserContext["wafFiles"] = Object.freeze({
  fetchWafFile: (url: string): Promise<Uint8Array> =>
    Promise.reject(
      new Error(`WAF_FILES_NOT_WIRED: this test's parser context reads no file (${url})`),
    ),
});

export function buildParserContext(
  options?: BuildParserContextOptions,
): ParserContext {
  const base: ParserContext = {
    httpClient: options?.httpClient ?? createRealHttpClient(),
    wafFiles: options?.wafFiles ?? _UNWIRED_WAF_FILES,
    nowMs: options?.nowMs ?? Date.now,
    archiveFloorDate: options?.archiveFloorDate ?? null,
    scheduledHorizon: options?.scheduledHorizon ?? null,
    ingestionTier: options?.ingestionTier ?? null,
    reportObservedListingKeys: options?.reportObservedListingKeys ?? ((): void => {}),
    getKnownPlatformKeys:
      options?.getKnownPlatformKeys ?? _defaultGetKnownPlatformKeys,
    getPlatformKeysAwaitingMinutes:
      options?.getPlatformKeysAwaitingMinutes ??
      _defaultGetPlatformKeysAwaitingMinutes,
    getHeldMinutesUrls: options?.getHeldMinutesUrls ?? _defaultGetHeldMinutesUrls,
    getHeldRecordingUrls:
      options?.getHeldRecordingUrls ?? _defaultGetHeldRecordingUrls,
    recordingCountDue: options?.recordingCountDue ?? _defaultRecordingCountDue,
    getWholeRenderRefusals:
      options?.getWholeRenderRefusals ?? _defaultGetWholeRenderRefusals,
  };
  return Object.freeze(base);
}

const defaultTestExtractClient: ExtractClient = createRealExtractClient(
  "http://watcher-test-extract.invalid",
  "",
  createRealHttpClient(),
);

const defaultTestTranscribeClient: TranscriberClient = createRealTranscriberClient(
  "http://watcher-test-transcribe.invalid",
  "",
  createRealHttpClient(),
);

const defaultTestClock: ActionClock = {
  nowMs: () => 0,
  sleep: async (): Promise<void> => {},
};

let cachedUnusedPool: DbPool | null = null;

export function unusedPool(): DbPool {
  if (cachedUnusedPool === null) {
    cachedUnusedPool = new pg.Pool({
      connectionString: "postgres://unused:unused@127.0.0.1:1/unused",
      max: 1,
    });
  }
  return cachedUnusedPool;
}

export interface BuildActionContextOptions {
  readonly httpClient?: HttpClient;
  readonly extractClient?: ExtractClient;
  readonly transcribeClient?: TranscriberClient;
  readonly clock?: ActionClock;
  readonly pool?: DbPool;
  readonly sourceRegistry?: readonly RegisteredBody[];
  readonly jurisdictionTimeZones?: readonly JurisdictionTimeZone[];
}

export function buildActionContext(
  options?: BuildActionContextOptions,
): ActionContext {
  return Object.freeze({
    httpClient: options?.httpClient ?? createRealHttpClient(),
    extractClient: options?.extractClient ?? defaultTestExtractClient,
    transcribeClient: options?.transcribeClient ?? defaultTestTranscribeClient,
    clock: options?.clock ?? defaultTestClock,
    pool: options?.pool ?? unusedPool(),
    sourceRegistry: options?.sourceRegistry ?? SOURCE_REGISTRY,
    jurisdictionTimeZones:
      options?.jurisdictionTimeZones ?? JURISDICTION_TIME_ZONES,
  });
}

export function unwrapOk<T>(r: DecodeOk<T> | DecodeErr): T {
  if (!r.ok) {
    throw new Error(r.error);
  }
  return r.value;
}

export function requireNotNull<T>(value: T | null, context: string): T {
  if (value === null) {
    throw new Error(`requireNotNull: ${context}`);
  }
  return value;
}
