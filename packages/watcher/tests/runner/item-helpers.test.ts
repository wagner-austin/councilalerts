import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { SourceType } from "@councilalerts/shared";
import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import {
  aggregateItemFailures,
  applyBootstrapFilters,
  formatPerItemFailures,
  intersectSucceededItemKeys,
  readItemDate,
  runWatcher,
} from "../../src/runner/index.js";
import {
  registerParser,
  resetParserRegistry,
} from "../../src/parsers/registry.js";
import {
  registerAction,
  resetActionRegistry,
} from "../../src/actions/registry.js";
import type {
  ParsedItem,
} from "../../src/parsers/registry.js";
import {
  buildFakeWatcher,
  failingWatcher,
} from "../_fake-watcher.js";
import {
  ITEM_A,
  actionCtx,
  buildConfig,
  parserCtx,
} from "./_harness.js";

import { installRunnerFixture } from "./_harness.js";

installRunnerFixture();

describe("intersectSucceededItemKeys", () => {
  const ITEM_A: ParsedItem = {
    key: "a",
    title: "Item A",
    url: "https://x/a",
    publishedAt: "",
    metadata: {},
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  const ITEM_B: ParsedItem = {
    key: "b",
    title: "Item B",
    url: "https://x/b",
    publishedAt: "",
    metadata: {},
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };

  it("returns every key when actionResults is empty (vacuous success)", () => {
    expect(intersectSucceededItemKeys([ITEM_A, ITEM_B], [])).toEqual([
      "a",
      "b",
    ]);
  });

  it("returns only keys present in every action's succeededItemKeys", () => {
    const result = intersectSucceededItemKeys(
      [ITEM_A, ITEM_B],
      [
        {
          type: "extract_pdf",
          attempted: 2,
          succeeded: 1,
          jobIds: ["j1"],
          succeededItemKeys: ["a"],
          terminallyFailedItemKeys: ["b"],
          pendingItemKeys: [],
          ineligibleItemKeys: [],
          failures: [],
        },
      ],
    );
    expect(result).toEqual(["a"]);
  });

  it("intersects across multiple actions (only items succeeding in both)", () => {
    const result = intersectSucceededItemKeys(
      [ITEM_A, ITEM_B],
      [
        {
          type: "extract_pdf",
          attempted: 2,
          succeeded: 2,
          jobIds: ["j1", "j2"],
          succeededItemKeys: ["a", "b"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          ineligibleItemKeys: [],
          failures: [],
        },
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 2,
          succeeded: 1,
          succeededItemKeys: ["a"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
      ],
    );
    expect(result).toEqual(["a"]);
  });
});

describe("readItemDate", () => {
  it("returns null when neither metadata.meetingDate nor publishedAt is usable", () => {
    expect(
      readItemDate({
        key: "k",
        title: "T",
        url: "u",
        publishedAt: "",
        metadata: {},
        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      }),
    ).toBeNull();
  });

  it("returns parsed date from metadata.meetingDate (ISO)", () => {
    const result = readItemDate({
      key: "k",
      title: "T",
      url: "u",
      publishedAt: "",
      metadata: { meetingDate: "2026-05-15" },
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    });
    expect(result).toBeInstanceOf(Date);
    expect(result?.getUTCFullYear()).toBe(2026);
    expect(result?.getUTCMonth()).toBe(4);
    expect(result?.getUTCDate()).toBe(15);
  });

  it("falls back to publishedAt when metadata.meetingDate is unparseable", () => {
    const result = readItemDate({
      key: "k",
      title: "T",
      url: "u",
      publishedAt: "Tue, 05 May 2026 18:00:00 GMT",
      metadata: { meetingDate: "not a date" },
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    });
    expect(result).toBeInstanceOf(Date);
    expect(result?.getUTCFullYear()).toBe(2026);
    expect(result?.getUTCMonth()).toBe(4);
  });

  it("returns null when metadata.meetingDate is empty string and publishedAt is empty", () => {
    expect(
      readItemDate({
        key: "k",
        title: "T",
        url: "u",
        publishedAt: "",
        metadata: { meetingDate: "" },
        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      }),
    ).toBeNull();
  });

  it("returns null when both metadata.meetingDate and publishedAt are unparseable", () => {
    expect(
      readItemDate({
        key: "k",
        title: "T",
        url: "u",
        publishedAt: "junk",
        metadata: { meetingDate: "" },
        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      }),
    ).toBeNull();
  });
});

describe("applyBootstrapFilters", () => {
  const NOW_MS = new Date("2026-05-15T12:00:00.000Z").getTime();
  const RECENT_ITEM: ParsedItem = {
    key: "recent",
    title: "Recent",
    url: "https://x/recent",
    publishedAt: "",
    metadata: { meetingDate: "2026-05-10" },
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  const OLD_ITEM: ParsedItem = {
    key: "old",
    title: "Old",
    url: "https://x/old",
    publishedAt: "",
    metadata: { meetingDate: "2025-01-01" },
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  const UNDATED_ITEM: ParsedItem = {
    key: "undated",
    title: "Undated",
    url: "https://x/undated",
    publishedAt: "",
    metadata: {},
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };

  it("returns input unchanged when both knobs are null", () => {
    const result = applyBootstrapFilters(
      [RECENT_ITEM, OLD_ITEM, UNDATED_ITEM],
      null,
      null,
      NOW_MS,
      true,
    );
    expect(result.kept.map((i) => i.key)).toEqual(["recent", "old", "undated"]);
    expect(result.skipped).toBe(0);
  });

  it("filters items older than max-age window on a bootstrap poll", () => {

    const result = applyBootstrapFilters(
      [RECENT_ITEM, OLD_ITEM, UNDATED_ITEM],
      30,
      null,
      NOW_MS,
      true,
    );
    expect(result.kept.map((i) => i.key)).toEqual(["recent", "undated"]);
    expect(result.skipped).toBe(1);
  });

  it("does NOT age-filter on a steady-state poll (non-empty seen-set)", () => {

    const result = applyBootstrapFilters(
      [RECENT_ITEM, OLD_ITEM, UNDATED_ITEM],
      30,
      null,
      NOW_MS,
      false,
    );
    expect(result.kept.map((i) => i.key)).toEqual([
      "recent",
      "old",
      "undated",
    ]);
    expect(result.skipped).toBe(0);
  });

  it("caps result at dispatchMaxPerRun and counts the overflow as skipped", () => {
    const result = applyBootstrapFilters(
      [RECENT_ITEM, OLD_ITEM, UNDATED_ITEM],
      null,
      2,
      NOW_MS,
      false,
    );
    expect(result.kept.map((i) => i.key)).toEqual(["recent", "old"]);
    expect(result.skipped).toBe(1);
  });

  it("applies both filters in order: age first, then cap (skipped counts both)", () => {

    const result = applyBootstrapFilters(
      [RECENT_ITEM, OLD_ITEM, UNDATED_ITEM],
      30,
      1,
      NOW_MS,
      true,
    );
    expect(result.kept.map((i) => i.key)).toEqual(["recent"]);
    expect(result.skipped).toBe(2);
  });
});

describe("aggregateItemFailures", () => {
  it("returns empty array when every action result has empty failures", () => {
    expect(
      aggregateItemFailures([
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 1,
          succeeded: 1,
          succeededItemKeys: ["a"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
      ]),
    ).toEqual([]);
  });

  it("flattens failures across multiple actions, preserving order", () => {
    const result = aggregateItemFailures([
      {
        type: "extract_pdf",
        attempted: 2,
        succeeded: 1,
        jobIds: ["j1"],
        succeededItemKeys: ["a"],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        ineligibleItemKeys: [],
        failures: [
          { itemKey: "b", itemTitle: "B", error: "first", terminal: false },
        ],
      },
      {
        type: "transcribe_meeting",
        jobIds: [],
        attempted: 2,
        succeeded: 1,
        succeededItemKeys: ["b"],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [
          { itemKey: "a", itemTitle: "A", error: "second", terminal: false },
        ],
      },
    ]);
    expect(result).toEqual([
      { itemKey: "b", itemTitle: "B", error: "first", terminal: false },
      { itemKey: "a", itemTitle: "A", error: "second", terminal: false },
    ]);
  });
});

describe("formatPerItemFailures", () => {
  it("returns empty string when failures is empty", () => {
    expect(formatPerItemFailures([])).toBe("");
  });

  it("renders one item failure as a single-line summary", () => {
    expect(
      formatPerItemFailures([
        { itemKey: "k1", itemTitle: "T1", error: "boom", terminal: false },
      ]),
    ).toBe("1 item failed:\n - k1 (T1): boom");
  });

  it("renders multiple item failures as a multi-line summary", () => {
    expect(
      formatPerItemFailures([
        { itemKey: "k1", itemTitle: "T1", error: "e1", terminal: false },
        { itemKey: "k2", itemTitle: "T2", error: "e2", terminal: true },
      ]),
    ).toBe("2 items failed:\n - k1 (T1): e1\n - k2 (T2): e2");
  });

  it("renders a body-scoped failure by title alone, with no empty key field", () => {

    expect(
      formatPerItemFailures([
        {
          itemKey: null,
          itemTitle: "redrive_stranded_attachments(irvine.council)",
          error: 'column "meeting_id" does not exist',
          terminal: false,
        },
      ]),
    ).toBe(
      '1 item failed:\n - redrive_stranded_attachments(irvine.council): column "meeting_id" does not exist',
    );
  });

  it("renders a mixed batch, keying the item failure and not the body-scoped one", () => {
    expect(
      formatPerItemFailures([
        { itemKey: "k1", itemTitle: "T1", error: "e1", terminal: false },
        { itemKey: null, itemTitle: "body(x.y)", error: "e2", terminal: false },
      ]),
    ).toBe("2 items failed:\n - k1 (T1): e1\n - body(x.y): e2");
  });
});

describe("runWatcher — DecodeErr propagation from WatcherClient", () => {
  beforeEach(() => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A] });
    registerAction("fake_action", { kind: "items", fn: async () => ({
      type: "transcribe_meeting",
      jobIds: [],
      attempted: 1,
      succeeded: 1,
      succeededItemKeys: ["a"],
      terminallyFailedItemKeys: [],
      pendingItemKeys: [],
      failures: [],
    }) });
  });

  afterEach(() => {
    resetParserRegistry();
    resetActionRegistry();
  });

  it("rethrows the chain when getSeenKeys returns DecodeErr", async () => {
    const failing = failingWatcher(buildFakeWatcher(), "getSeenKeys", "seen boom");
    await expect(
      runWatcher(buildConfig(), failing, parserCtx, actionCtx, {
        dryRun: false,
        runId: 1,
        priority: 0,
      }),
    ).rejects.toThrow(/getSeenKeys failed: seen boom/);
  });

  it("rethrows the chain when hasSeenHistory returns DecodeErr", async () => {

    const failing = failingWatcher(
      buildFakeWatcher(),
      "hasSeenHistory",
      "history boom",
    );
    await expect(
      runWatcher(buildConfig(), failing, parserCtx, actionCtx, {
        dryRun: false,
        runId: 1,
        priority: 0,
      }),
    ).rejects.toThrow(/hasSeenHistory failed: history boom/);
  });

  it("rethrows the chain when markSeen returns DecodeErr", async () => {
    const failing = failingWatcher(buildFakeWatcher(), "markSeen", "mark boom");
    await expect(
      runWatcher(buildConfig(), failing, parserCtx, actionCtx, {
        dryRun: false,
        runId: 1,
        priority: 0,
      }),
    ).rejects.toThrow(/markSeen failed for a: mark boom/);
  });
});
