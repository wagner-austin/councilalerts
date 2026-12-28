import { SourceType } from "@councilalerts/shared";
import {
  describe,
  expect,
  it,
} from "vitest";
import {
  runWatcher,
} from "../../src/runner/index.js";
import {
  registerParser,
} from "../../src/parsers/registry.js";
import {
  registerAction,
} from "../../src/actions/registry.js";
import type {
  ItemsParserFn,
  ParsedItem,
} from "../../src/parsers/registry.js";
import type {
  ItemsActionFn,
  ItemsActionInput,
} from "../../src/actions/types/index.js";
import { buildFakeWatcher } from "../_fake-watcher.js";
import { unwrapOk } from "../_test-hooks.js";
import {
  ITEM_A,
  ITEM_B,
  actionCtx,
  buildConfig,
  parserCtx,
} from "./_harness.js";

import { installRunnerFixture } from "./_harness.js";

installRunnerFixture();

describe("runWatcher", () => {
  it("returns items and newItems, dispatches each action, and marks seen", async () => {
    const fakeParser: ItemsParserFn = async () => [ITEM_A, ITEM_B];
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: fakeParser });

    const seenInputs: ItemsActionInput[] = [];
    const fakeAction: ItemsActionFn = async (input) => {
      seenInputs.push(input);
      return {
        type: "transcribe_meeting",
        jobIds: [],
        attempted: input.items.length,
        succeeded: input.items.length,
        succeededItemKeys: input.items.map((i) => i.key),
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
      };
    };
    registerAction("fake_action", { kind: "items", fn: fakeAction });

    const client = buildFakeWatcher();
    const watcher = buildConfig();

    const report = await runWatcher(
      watcher,
      client,
      parserCtx,
      actionCtx,
      { dryRun: false, runId: 1, priority: 0 },
    );

    expect(report.items).toHaveLength(2);
    expect(report.newItems).toHaveLength(2);
    expect(report.actionResults).toEqual([
      {
        kind: "items",
        result: {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 2,
          succeeded: 2,
          succeededItemKeys: ["a", "b"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
      },
    ]);

    expect(report.markedSeenKeys).toEqual(["a", "b"]);
    expect(report.itemFailures).toEqual([]);
    expect(seenInputs).toHaveLength(1);
    expect(seenInputs[0]?.actionConfig).toEqual({ who: "me" });

    const seenAfter = unwrapOk(await client.getSeenKeys({ watcherId: watcher.id }));
    expect(seenAfter.has("a")).toBe(true);
    expect(seenAfter.has("b")).toBe(true);
  });

  it("filters out already-seen items via watcher_seen", async () => {
    const fakeParser: ItemsParserFn = async () => [ITEM_A, ITEM_B];
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: fakeParser });

    let actionCallCount = 0;
    let lastItems: readonly ParsedItem[] = [];
    const fakeAction: ItemsActionFn = async (input) => {
      actionCallCount++;
      lastItems = input.items;
      return {
        type: "transcribe_meeting",
        jobIds: [],
        attempted: input.items.length,
        succeeded: input.items.length,
        succeededItemKeys: input.items.map((i) => i.key),
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
      };
    };
    registerAction("fake_action", { kind: "items", fn: fakeAction });

    const client = buildFakeWatcher({ seenKeys: new Set(["a"]) });
    const report = await runWatcher(
      buildConfig(),
      client,
      parserCtx,
      actionCtx,
      { dryRun: false, runId: 1, priority: 0 },
    );

    expect(report.newItems).toHaveLength(1);
    expect(report.newItems[0]?.key).toBe("b");
    expect(actionCallCount).toBe(1);
    expect(lastItems).toEqual([ITEM_B]);
  });

  it("dryRun skips actions and does not mark seen", async () => {
    const fakeParser: ItemsParserFn = async () => [ITEM_A];
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: fakeParser });
    let actionCalls = 0;
    registerAction("fake_action", { kind: "items", fn: async () => {
      actionCalls++;
      return {
        type: "transcribe_meeting",
        jobIds: [],
        attempted: 0,
        succeeded: 0,
        succeededItemKeys: [],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
      };
    } });

    const client = buildFakeWatcher();
    const watcher = buildConfig();
    const report = await runWatcher(
      watcher,
      client,
      parserCtx,
      actionCtx,
      { dryRun: true },
    );

    expect(report.newItems).toHaveLength(1);
    expect(report.actionResults).toEqual([]);
    expect(actionCalls).toBe(0);
    const seenAfter = unwrapOk(await client.getSeenKeys({ watcherId: watcher.id }));
    expect(seenAfter.has("a")).toBe(false);
  });

  it("propagates parser error without recording or markingSeen", async () => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => {
      throw new Error("granicus down");
    } });
    registerAction("fake_action", { kind: "items", fn: async () => ({
      type: "transcribe_meeting",
      jobIds: [],
      attempted: 0,
      succeeded: 0,
      succeededItemKeys: [],
      terminallyFailedItemKeys: [],
      pendingItemKeys: [],
      failures: [],
    }) });
    const client = buildFakeWatcher();
    await expect(
      runWatcher(buildConfig(), client, parserCtx, actionCtx, {
        dryRun: false,
        runId: 1,
        priority: 0,
      }),
    ).rejects.toThrow("granicus down");
  });

  it("propagates action error and does NOT mark items seen", async () => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A, ITEM_B] });
    registerAction("fake_action", { kind: "items", fn: async () => {
      throw new Error("action 500");
    } });
    const client = buildFakeWatcher();
    const watcher = buildConfig();
    await expect(
      runWatcher(watcher, client, parserCtx, actionCtx, { dryRun: false, runId: 1, priority: 0 }),
    ).rejects.toThrow("action 500");
    const seenAfter = unwrapOk(await client.getSeenKeys({ watcherId: watcher.id }));
    expect(seenAfter.size).toBe(0);
  });

  it("runs multiple actions in declared order", async () => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A] });
    const order: string[] = [];
    registerAction("first_action", { kind: "items", fn: async () => {
      order.push("first");
      return {
        type: "extract_pdf",
        attempted: 1,
        succeeded: 1,
        jobIds: ["job-first"],
        succeededItemKeys: ["a"],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        ineligibleItemKeys: [],
        failures: [],
      };
    } });
    registerAction("second_action", { kind: "items", fn: async () => {
      order.push("second");
      return {
        type: "transcribe_meeting",
        jobIds: [],
        attempted: 1,
        succeeded: 1,
        succeededItemKeys: ["a"],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
      };
    } });
    const watcher = buildConfig({
      actions: [
        { type: "first_action", config: {} },
        { type: "second_action", config: {} },
      ],
    });
    const report = await runWatcher(
      watcher,
      buildFakeWatcher(),
      parserCtx,
      actionCtx,
      { dryRun: false, runId: 1, priority: 0 },
    );
    expect(order).toEqual(["first", "second"]);
    expect(report.actionResults.map((r) => r.result.type)).toEqual([
      "extract_pdf",
      "transcribe_meeting",
    ]);
  });

  it("returns empty actionResults when newItems is empty (still calls actions)", async () => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A] });
    const client = buildFakeWatcher({ seenKeys: new Set(["a"]) });
    let calls = 0;
    let lastInputItems: readonly ParsedItem[] = [];
    registerAction("fake_action", { kind: "items", fn: async (input) => {
      calls++;
      lastInputItems = input.items;
      return {
        type: "transcribe_meeting",
        jobIds: [],
        attempted: 0,
        succeeded: 0,
        succeededItemKeys: [],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
      };
    } });
    const report = await runWatcher(
      buildConfig(),
      client,
      parserCtx,
      actionCtx,
      { dryRun: false, runId: 1, priority: 0 },
    );
    expect(report.newItems).toEqual([]);
    expect(calls).toBe(1);
    expect(lastInputItems).toEqual([]);
    expect(report.actionResults).toEqual([
      {
        kind: "items",
        result: {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 0,
          succeeded: 0,
          succeededItemKeys: [],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
      },
    ]);
    expect(report.markedSeenKeys).toEqual([]);
    expect(report.itemFailures).toEqual([]);
  });

  it(
    "marks only the cross-action resolved intersection seen when an " +
      "action returns transient per-item failures",
    async () => {

      registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A, ITEM_B] });
      registerAction("fake_action", { kind: "items", fn: async (input) => {
        const succeededItem = input.items[0];
        const failedItem = input.items[1];
        if (succeededItem === undefined || failedItem === undefined) {
          throw new Error("test fixture expects two items");
        }
        return {
          type: "extract_pdf",
          attempted: 2,
          succeeded: 1,
          jobIds: ["job-a"],
          succeededItemKeys: [succeededItem.key],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          ineligibleItemKeys: [],
          failures: [
            {
              itemKey: failedItem.key,
              itemTitle: failedItem.title,
              error: "POST /jobs/from_url failed (503): upstream down",
              terminal: false,
            },
          ],
        };
      } });
      const client = buildFakeWatcher();
      const watcher = buildConfig({
        actions: [{ type: "fake_action", config: {} }],
      });
      const report = await runWatcher(
        watcher,
        client,
        parserCtx,
        actionCtx,
        { dryRun: false, runId: 1, priority: 0 },
      );
      expect(report.markedSeenKeys).toEqual(["a"]);
      expect(report.itemFailures).toHaveLength(1);
      expect(report.itemFailures[0]?.itemKey).toBe("b");
      expect(report.itemFailures[0]?.terminal).toBe(false);
      expect(report.itemFailures[0]?.error).toContain("503");

      expect(report.deferredKeys).toEqual(["b"]);
      const seen = unwrapOk(await client.getSeenKeys({ watcherId: watcher.id }));
      expect(seen.has("a")).toBe(true);
    },
  );

  it(
    "marks terminally-failed items seen so a structurally-broken upstream " +
      "doc does not retry on every poll",
    async () => {

      registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A, ITEM_B] });
      registerAction("fake_action", { kind: "items", fn: async (input) => {
        const succeededItem = input.items[0];
        const terminalItem = input.items[1];
        if (succeededItem === undefined || terminalItem === undefined) {
          throw new Error("test fixture expects two items");
        }
        return {
          type: "extract_pdf",
          attempted: 2,
          succeeded: 1,
          jobIds: ["job-a"],
          succeededItemKeys: [succeededItem.key],
          terminallyFailedItemKeys: [terminalItem.key],
          pendingItemKeys: [],
          ineligibleItemKeys: [],
          failures: [
            {
              itemKey: terminalItem.key,
              itemTitle: terminalItem.title,
              error:
                "POST /jobs/from_url failed (400): " +
                `{"error":"Unsupported Content-Type 'text/html' for ...",` +
                `"type":"ValueError"}`,
              terminal: true,
            },
          ],
        };
      } });
      const client = buildFakeWatcher();
      const watcher = buildConfig({
        actions: [{ type: "fake_action", config: {} }],
      });
      const report = await runWatcher(
        watcher,
        client,
        parserCtx,
        actionCtx,
        { dryRun: false, runId: 1, priority: 0 },
      );

      expect(report.markedSeenKeys).toEqual(["a", "b"]);

      expect(report.itemFailures).toHaveLength(1);
      expect(report.itemFailures[0]?.itemKey).toBe("b");
      expect(report.itemFailures[0]?.terminal).toBe(true);
      expect(report.itemFailures[0]?.error).toContain("Unsupported Content-Type");
      const seen = unwrapOk(await client.getSeenKeys({ watcherId: watcher.id }));
      expect(seen.has("a")).toBe(true);
      expect(seen.has("b")).toBe(true);
    },
  );

  it(
    "computes intersection across multiple actions: item only marked " +
      "seen if every action either succeeded or terminally failed for it",
    async () => {
      registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A, ITEM_B] });

      registerAction("first_action", { kind: "items", fn: async (input) => ({
        type: "extract_pdf",
        attempted: input.items.length,
        succeeded: input.items.length,
        jobIds: input.items.map((i) => `job-${i.key}`),
        succeededItemKeys: input.items.map((i) => i.key),
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        ineligibleItemKeys: [],
        failures: [],
      }) });

      registerAction("second_action", { kind: "items", fn: async (input) => {
        const a = input.items.find((i) => i.key === "a");
        const b = input.items.find((i) => i.key === "b");
        if (a === undefined || b === undefined) {
          throw new Error("test fixture expects items 'a' and 'b'");
        }
        return {
          type: "extract_pdf",
          attempted: 2,
          succeeded: 1,
          jobIds: ["second-a"],
          succeededItemKeys: ["a"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          ineligibleItemKeys: [],
          failures: [
            {
              itemKey: b.key,
              itemTitle: b.title,
              error: "second action transiently failed for b",
              terminal: false,
            },
          ],
        };
      } });
      const client = buildFakeWatcher();
      const watcher = buildConfig({
        actions: [
          { type: "first_action", config: {} },
          { type: "second_action", config: {} },
        ],
      });
      const report = await runWatcher(
        watcher,
        client,
        parserCtx,
        actionCtx,
        { dryRun: false, runId: 1, priority: 0 },
      );

      expect(report.markedSeenKeys).toEqual(["a"]);
      expect(report.deferredKeys).toEqual(["b"]);
      expect(report.itemFailures).toHaveLength(1);
      expect(report.itemFailures[0]?.itemKey).toBe("b");
      const seen = unwrapOk(await client.getSeenKeys({ watcherId: watcher.id }));
      expect(seen.has("a")).toBe(true);
    },
  );
});
