import {
  afterEach,
  beforeEach,
} from "vitest";
import type {
  WatcherConfig,
} from "@councilalerts/db";
import { SourceType } from "@councilalerts/shared";
import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import {
  resetParserRegistry,
} from "../../src/parsers/registry.js";
import {
  resetActionRegistry,
} from "../../src/actions/registry.js";
import type {
  ParsedItem,
  ParserContext,
} from "../../src/parsers/registry.js";
import type {
  ActionContext,
} from "../../src/actions/types/index.js";
import {
  buildActionContext,
  buildParserContext,
  unusedPool,
} from "../_test-hooks.js";

export const TEST_TENANT_ID = "00000000-0000-0000-0000-000000000001";
export const FIXED_DATE = new Date("2026-01-01T00:00:00.000Z");

export const ITEM_A: ParsedItem = {
  key: "a",
  title: "Item A",
  url: "https://x/a",
  publishedAt: "",
  metadata: {},
  downloadAccess: OPEN_DOWNLOAD_ACCESS,
};
export const ITEM_B: ParsedItem = {
  key: "b",
  title: "Item B",
  url: "https://x/b",
  publishedAt: "",
  metadata: {},
  downloadAccess: OPEN_DOWNLOAD_ACCESS,
};

export function buildConfig(overrides: Partial<WatcherConfig> = {}): WatcherConfig {
  const base: WatcherConfig = {
    id: 1,
    tenantId: TEST_TENANT_ID,
    name: "test",
    sourceType: SourceType.YoutubeChannel,
    sourceConfig: {},
    pollIntervalMinutes: 5,
    actions: [{ type: "fake_action", config: { who: "me" } }],
    enabled: true,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    lastReconciledAt: null,
    bootstrapMaxAgeDays: null,
    dispatchMaxPerRun: null,
    freshnessThresholdHours: null,
  };
  return { ...base, ...overrides };
}

export const parserCtx: ParserContext = buildParserContext();
export const actionCtx: ActionContext = buildActionContext({ pool: unusedPool() });

export function installRunnerFixture(): void {
  beforeEach(() => {
    resetParserRegistry();
    resetActionRegistry();
  });

  afterEach(() => {
    resetParserRegistry();
    resetActionRegistry();
  });
}
