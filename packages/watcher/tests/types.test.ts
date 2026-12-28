import { describe, expect, it } from "vitest";
import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { JobStatus } from "@councilalerts/shared";
import {
  encodeParsedItem,
  encodeWatcherAction,
  encodeWatcherConfig,
  encodeWatcherRun,
} from "../src/types.js";
import type {
  WatcherAction,
  WatcherConfig,
  WatcherRun,
} from "../src/types.js";
import type { ParsedItem } from "../src/parsers/registry.js";
import { TEST_TENANT_ID } from "./_test-hooks.js";

const DEFAULT_DATE = new Date("2026-01-01T00:00:00.000Z");

describe("encodeWatcherAction", () => {
  it("formats type and config inline", () => {
    const action: WatcherAction = {
      type: "transcribe_meeting",
      config: { bodySlug: "council" },
    };
    expect(encodeWatcherAction(action)).toBe(
      'transcribe_meeting {"bodySlug":"council"}',
    );
  });

  it("formats an empty config as empty object literal", () => {
    expect(encodeWatcherAction({ type: "noop", config: {} })).toBe("noop {}");
  });
});

describe("encodeWatcherConfig", () => {
  it("formats a watcher config with one or more actions", () => {
    const config: WatcherConfig = {
      id: 1,
      tenantId: TEST_TENANT_ID,
      name: "council-watcher",
      sourceType: "granicus",
      sourceConfig: { granicusSubdomain: "irvine", viewId: 68 },
      pollIntervalMinutes: 5,
      actions: [
        { type: "transcribe_meeting", config: { bodySlug: "council" } },
        { type: "extract_pdf", config: { category: "minutes" } },
      ],
      enabled: true,
      createdAt: DEFAULT_DATE,
      updatedAt: DEFAULT_DATE,
      lastReconciledAt: null,
      bootstrapMaxAgeDays: null,
      dispatchMaxPerRun: null,
      freshnessThresholdHours: null,
    };
    const result = encodeWatcherConfig(config);
    expect(result).toContain("council-watcher [granicus]");
    expect(result).toContain("ID: 1");
    expect(result).toContain("Enabled: true");
    expect(result).toContain("Poll interval: 5 minutes");
    expect(result).toContain("Actions:");
    expect(result).toContain("transcribe_meeting");
    expect(result).toContain("extract_pdf");
    expect(result).toContain("2026-01-01");
  });

  it("renders '(none)' when actions is empty", () => {
    const config: WatcherConfig = {
      id: 2,
      tenantId: TEST_TENANT_ID,
      name: "silent-watcher",
      sourceType: "granicus",
      sourceConfig: {},
      pollIntervalMinutes: 5,
      actions: [],
      enabled: true,
      createdAt: DEFAULT_DATE,
      updatedAt: DEFAULT_DATE,
      lastReconciledAt: null,
      bootstrapMaxAgeDays: null,
      dispatchMaxPerRun: null,
      freshnessThresholdHours: null,
    };
    expect(encodeWatcherConfig(config)).toContain("Actions: (none)");
  });
});

describe("encodeWatcherRun", () => {
  it("formats a completed run (zero skipped omits the skip line)", () => {
    const run: WatcherRun = {
      id: 1,
      watcherId: 1,
      ranAt: DEFAULT_DATE,
      status: JobStatus.Completed,
      itemsFound: 5,
      itemsSucceeded: 2,
      itemsTerminallyFailed: 0,
      itemsSkipped: 0,
      itemsPending: 0,
      errorMessage: "",
      targetedPlatformKeys: null,
    };
    const result = encodeWatcherRun(run);
    expect(result).toContain("completed");
    expect(result).toContain("Found: 5");

    expect(result).toContain("Succeeded: 2");
    expect(result).toContain("Terminally failed: 0");
    expect(result).not.toContain("Notified:");
    expect(result).not.toContain("Skipped by bootstrap filters");
    expect(result).not.toContain("Error:");
  });

  it("includes error message on a failed run", () => {
    const run: WatcherRun = {
      id: 2,
      watcherId: 1,
      ranAt: DEFAULT_DATE,
      status: JobStatus.Failed,
      itemsFound: 0,
      itemsSucceeded: 0,
      itemsTerminallyFailed: 0,
      itemsSkipped: 0,
      itemsPending: 0,
      errorMessage: "Connection refused",
      targetedPlatformKeys: null,
    };
    const result = encodeWatcherRun(run);
    expect(result).toContain("failed");
    expect(result).toContain("Error: Connection refused");
  });

  it("surfaces a non-zero items_skipped count", () => {
    const run: WatcherRun = {
      id: 3,
      watcherId: 1,
      ranAt: DEFAULT_DATE,
      status: JobStatus.Completed,
      itemsFound: 17,
      itemsSucceeded: 0,
      itemsTerminallyFailed: 0,
      itemsSkipped: 17,
      itemsPending: 0,
      errorMessage: "",
      targetedPlatformKeys: null,
    };
    const result = encodeWatcherRun(run);
    expect(result).toContain("Skipped by bootstrap filters: 17");
    expect(result).not.toContain("Pending in the extraction queue");
  });

  it("surfaces a non-zero items_pending count with no error line", () => {

    const run: WatcherRun = {
      id: 4,
      watcherId: 1,
      ranAt: DEFAULT_DATE,
      status: JobStatus.Completed,
      itemsFound: 130,
      itemsSucceeded: 5,
      itemsTerminallyFailed: 0,
      itemsSkipped: 0,
      itemsPending: 125,
      errorMessage: "",
      targetedPlatformKeys: null,
    };
    const result = encodeWatcherRun(run);
    expect(result).toContain("Pending in the extraction queue: 125");
    expect(result).not.toContain("Error:");
  });

  it("renders targeted_platform_keys when present on a targeted redrive run", () => {
    const run: WatcherRun = {
      id: 5,
      watcherId: 1,
      ranAt: DEFAULT_DATE,
      status: JobStatus.Completed,
      itemsFound: 1,
      itemsSucceeded: 1,
      itemsTerminallyFailed: 0,
      itemsSkipped: 0,
      itemsPending: 0,
      errorMessage: "",
      targetedPlatformKeys: ["provox_meeting_id:1040"],
    };
    const result = encodeWatcherRun(run);
    expect(result).toContain("Targeted platform keys: provox_meeting_id:1040");
    expect(result).not.toContain("Error:");
  });
});

describe("encodeParsedItem", () => {
  it("formats an item with a published date", () => {
    const item: ParsedItem = {
      key: "abc-123",
      title: "Council Meeting",
      url: "https://example.com/agenda",
      publishedAt: "2026-04-23",
      metadata: { meetingDate: "2026-04-23" },
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    };
    const result = encodeParsedItem(item);
    expect(result).toContain("Council Meeting (2026-04-23)");
    expect(result).toContain("https://example.com/agenda");
  });

  it("formats an item without a published date", () => {
    const item: ParsedItem = {
      key: "xyz-789",
      title: "Board Meeting",
      url: "https://example.com",
      publishedAt: "",
      metadata: {},
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    };
    const result = encodeParsedItem(item);
    expect(result).toContain("Board Meeting");
    expect(result).not.toContain("(");
  });
});
