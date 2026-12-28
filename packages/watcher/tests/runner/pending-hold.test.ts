import {
  describe,
  expect,
  it,
} from "vitest";
import { SourceType } from "@councilalerts/shared";
import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import {
  assertExhaustiveItemPartition,
  collectPendingItemKeys,
  runWatcher,
} from "../../src/runner/index.js";
import {
  registerAction,
} from "../../src/actions/registry.js";
import {
  registerParser,
} from "../../src/parsers/registry.js";
import type {
  ItemsParserFn,
  ParsedItem,
} from "../../src/parsers/registry.js";
import type {
  ItemsActionFn,
  ItemsActionInput,
} from "../../src/actions/types/index.js";
import type {
  WatcherClient,
} from "../../src/hooks/index.js";
import {
  buildFakeWatcher,
} from "../_fake-watcher.js";
import {
  ITEM_A,
  ITEM_B,
  actionCtx,
  buildConfig,
  installRunnerFixture,
  parserCtx,
} from "./_harness.js";

installRunnerFixture();

const P_ITEM = (key: string): ParsedItem => ({
  key,
  title: key.toUpperCase(),
  url: "",
  publishedAt: "",
  metadata: {},
  downloadAccess: OPEN_DOWNLOAD_ACCESS,
});

function inputOf(items: readonly ParsedItem[]): ItemsActionInput {
  return {
    watcher: buildConfig(),
    items,
    actionConfig: {},
    watcherRunId: 1,
    priority: 0,
  };
}

function partitioningAction(
  succeeded: readonly string[],
  pending: readonly string[],
): ItemsActionFn {
  return async (input) => {
    const failed = input.items.filter(
      (i) => !succeeded.includes(i.key) && !pending.includes(i.key),
    );
    return {
      type: "transcribe_meeting",
      jobIds: [],
      attempted: input.items.length,
      succeeded: succeeded.length,
      succeededItemKeys: input.items.filter((i) => succeeded.includes(i.key)).map((i) => i.key),
      terminallyFailedItemKeys: [],
      pendingItemKeys: input.items.filter((i) => pending.includes(i.key)).map((i) => i.key),
      failures: failed.map((i) => ({
        itemKey: i.key,
        itemTitle: i.title,
        error: "network blip",
        terminal: false,
      })),
    };
  };
}

describe("assertExhaustiveItemPartition — the pending arm", () => {
  it("admits an item that is pending and nowhere else", () => {
    assertExhaustiveItemPartition(
      "w1",
      {
        type: "transcribe_meeting",
        jobIds: ["j1"],
        attempted: 2,
        succeeded: 1,
        succeededItemKeys: ["a"],
        terminallyFailedItemKeys: [],
        pendingItemKeys: ["b"],
        failures: [],
      },
      [P_ITEM("a"), P_ITEM("b")],
    );
  });

  it.each([
    { arm: "succeeded", succeededItemKeys: ["b"], terminallyFailedItemKeys: [], failures: [] },
    { arm: "terminally failed", succeededItemKeys: [], terminallyFailedItemKeys: ["b"], failures: [] },
    {
      arm: "failed",
      succeededItemKeys: [],
      terminallyFailedItemKeys: [],
      failures: [{ itemKey: "b", itemTitle: "B", error: "blip", terminal: false }],
    },
  ])("throws when a pending key is also $arm", ({ succeededItemKeys, terminallyFailedItemKeys, failures }) => {
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 1,
          succeeded: succeededItemKeys.length,
          succeededItemKeys,
          terminallyFailedItemKeys,
          pendingItemKeys: ["b"],
          failures,
        },
        [P_ITEM("b")],
      ),
    ).toThrow(/reported keys as pending AND as succeeded, terminally failed or failed: b/);
  });

  it("throws on a pending key the input never contained", () => {
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 1,
          succeeded: 1,
          succeededItemKeys: ["a"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: ["ghost"],
          failures: [],
        },
        [P_ITEM("a")],
      ),
    ).toThrow(/phantom keys\): ghost/);
  });

  it("names the pending arm when an item lands in none", () => {
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 1,
          succeeded: 0,
          succeededItemKeys: [],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
        [P_ITEM("a")],
      ),
    ).toThrow(/not succeeded, not terminally failed, not pending, no failure entry/);
  });
});

describe("collectPendingItemKeys", () => {
  const items = [P_ITEM("a"), P_ITEM("b"), P_ITEM("c")];

  it("returns nothing with no actions: nothing can be queued", () => {
    expect(collectPendingItemKeys(items, [])).toEqual([]);
  });

  it("holds an item every action succeeded or pended, with at least one pending, in input order", async () => {
    const first = await partitioningAction(["a", "c"], ["b"])(inputOf(items), actionCtx);
    const second = await partitioningAction(["b"], ["c", "a"])(inputOf(items), actionCtx);
    expect(collectPendingItemKeys(items, [first, second])).toEqual(["a", "b", "c"]);
  });

  it("does not hold an item every action succeeded: that item is resolved, not pending", async () => {
    const result = await partitioningAction(["a", "b", "c"], [])(inputOf(items), actionCtx);
    expect(collectPendingItemKeys(items, [result])).toEqual([]);
  });

  it("does not hold an item one action pended and another failed: that is a miss to defer", async () => {
    const one = [P_ITEM("a")];
    const first = await partitioningAction([], ["a"])(inputOf(one), actionCtx);
    const second = await partitioningAction([], [])(inputOf(one), actionCtx);
    expect(collectPendingItemKeys(one, [first, second])).toEqual([]);
  });
});

describe("runWatcher holds a pending item", () => {
  it("leaves it unseen with no deferRetry write, counts it, and dispatches it again next run", async () => {
    const parser: ItemsParserFn = async () => [ITEM_A, ITEM_B];
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: parser });
    const dispatched: string[][] = [];
    const recording: ItemsActionFn = async (input, ctx) => {
      dispatched.push(input.items.map((i) => i.key));
      return partitioningAction([ITEM_A.key], [ITEM_B.key])(input, ctx);
    };
    registerAction("fake_action", { kind: "items", fn: recording });
    const deferCalls: Parameters<WatcherClient["deferRetry"]>[0][] = [];
    const client = buildFakeWatcher({
      onDeferRetry: (params) => deferCalls.push(params),
    });
    const watcher = buildConfig();

    const first = await runWatcher(watcher, client, parserCtx, actionCtx, {
      dryRun: false,
      runId: 1,
      priority: 0,
    });
    expect(first.markedSeenKeys).toEqual([ITEM_A.key]);
    expect(first.pendingKeys).toEqual([ITEM_B.key]);
    expect(first.itemsPending).toBe(1);
    expect(first.deferredKeys).toEqual([]);
    expect(first.itemFailures).toEqual([]);
    expect(first.itemsSucceeded).toBe(1);
    expect(first.itemsTerminallyFailed).toBe(0);

    expect(deferCalls).toEqual([]);

    const second = await runWatcher(watcher, client, parserCtx, actionCtx, {
      dryRun: false,
      runId: 2,
      priority: 0,
    });

    expect(second.newItems.map((i) => i.key)).toEqual([ITEM_B.key]);
    expect(second.pendingKeys).toEqual([ITEM_B.key]);
    expect(dispatched).toEqual([[ITEM_A.key, ITEM_B.key], [ITEM_B.key]]);
    expect(deferCalls).toEqual([]);
  });

  it("defers an item one action pended and another failed, and does not count it pending", async () => {
    const parser: ItemsParserFn = async () => [ITEM_B];
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: parser });
    registerAction("fake_action", { kind: "items", fn: partitioningAction([], [ITEM_B.key]) });
    registerAction("second_action", { kind: "items", fn: partitioningAction([], []) });
    const deferCalls: Parameters<WatcherClient["deferRetry"]>[0][] = [];
    const client = buildFakeWatcher({
      onDeferRetry: (params) => deferCalls.push(params),
    });
    const watcher = buildConfig({
      actions: [
        { type: "fake_action", config: {} },
        { type: "second_action", config: {} },
      ],
    });

    const report = await runWatcher(watcher, client, parserCtx, actionCtx, {
      dryRun: false,
      runId: 1,
      priority: 0,
    });
    expect(report.pendingKeys).toEqual([]);
    expect(report.itemsPending).toBe(0);
    expect(report.deferredKeys).toEqual([ITEM_B.key]);
    expect(deferCalls).toHaveLength(1);
    expect(report.itemFailures.map((f) => f.error)).toEqual(["network blip"]);
  });

  it("a dry run holds nothing", async () => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A] });
    registerAction("fake_action", { kind: "items", fn: partitioningAction([], [ITEM_A.key]) });
    const report = await runWatcher(buildConfig(), buildFakeWatcher(), parserCtx, actionCtx, {
      dryRun: true,
    });
    expect(report.pendingKeys).toEqual([]);
    expect(report.itemsPending).toBe(0);
  });
});
