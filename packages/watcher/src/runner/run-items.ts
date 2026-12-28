import type { WatcherConfig } from "@councilalerts/db";
import type { WatcherClient } from "../hooks/index.js";
import type { ParsedItem } from "../parsers/registry.js";
import type {
  ActionContext,
  ItemsActionFn,
} from "../actions/types/index.js";
import { getAction } from "../actions/registry.js";
import {
  _EMPTY_DISPATCHED,
  _EMPTY_ITEM_FAILURES,
  _EMPTY_ITEMS,
  _EMPTY_KEYS,
  _EMPTY_MEETING_FAILURES,
  _EMPTY_MEETINGS,
  _EMPTY_UNRESOLVED_MEETINGS,
} from "./types.js";
import type {
  DispatchRunOptions,
  DispatchedItemsActionResult,
  DispatchedMeetingsActionResult,
  DryRunOptions,
  RunReport,
} from "./types.js";
import { applyBootstrapFilters } from "./bootstrap-filter.js";
import {
  assertExhaustiveItemPartition,
  collectPendingItemKeys,
  intersectResolvedItemKeys,
  intersectSucceededItemKeys,
} from "./item-resolution.js";
import { aggregateItemFailures } from "./failure-format.js";
import { _deferUnresolvedLoop, _markSeenLoop } from "./mark-seen.js";
import { readSeenState } from "./seen-state.js";

export async function _runItemsWatcher(
  watcher: WatcherConfig,
  parserFetch: () => Promise<readonly ParsedItem[]>,
  client: WatcherClient,
  actionCtx: ActionContext,
  options: DryRunOptions | DispatchRunOptions,
): Promise<RunReport> {
  const items = await parserFetch();
  const { seenKeys, isFirstPoll } = await readSeenState(watcher, client);
  const dedupedItems = items.filter((item) => !seenKeys.has(item.key));
  const { kept: newItems, skipped: itemsSkipped } = applyBootstrapFilters(
    dedupedItems,
    watcher.bootstrapMaxAgeDays,
    watcher.dispatchMaxPerRun,
    actionCtx.clock.nowMs(),
    isFirstPoll,
  );

  if (options.dryRun) {
    const dryReport: RunReport = {
      fetchKind: "items",
      items,
      newItems,
      meetings: _EMPTY_MEETINGS,
      testMeetings: _EMPTY_MEETINGS,
      newMeetings: _EMPTY_MEETINGS,
      actionResults: _EMPTY_DISPATCHED,
      markedSeenKeys: _EMPTY_KEYS,
      deferredKeys: _EMPTY_KEYS,
      pendingKeys: _EMPTY_KEYS,
      itemsSucceeded: 0,
      itemsTerminallyFailed: 0,
      itemsSkipped,
      itemsPending: 0,
      itemFailures: _EMPTY_ITEM_FAILURES,
      meetingFailures: _EMPTY_MEETING_FAILURES,

      unresolvedMeetings: _EMPTY_UNRESOLVED_MEETINGS,
    };
    return Object.freeze(dryReport);
  }

  const itemsResults: Awaited<ReturnType<ItemsActionFn>>[] = [];
  const allResults: Awaited<ReturnType<ItemsActionFn>>[] = [];
  const dispatched: (DispatchedItemsActionResult | DispatchedMeetingsActionResult)[] = [];
  for (const action of watcher.actions) {
    const handler = getAction(action.type);
    if (handler.kind === "meetings") {
      throw new Error(
        `runWatcher(${watcher.name}): action "${action.type}" is kind="${handler.kind}" but watcher's parser is kind="items"; action/parser kinds must match.`,
      );
    }
    const actionItems = handler.kind === "body" ? _EMPTY_ITEMS : newItems;
    const result = await handler.fn(
      {
        watcher,
        items: actionItems,
        actionConfig: action.config,
        watcherRunId: options.runId,
        priority: options.priority,
      },
      actionCtx,
    );
    assertExhaustiveItemPartition(watcher.name, result, actionItems);
    if (handler.kind === "items") itemsResults.push(result);
    allResults.push(result);
    dispatched.push({ kind: "items", result });
  }

  const markedSeen = intersectResolvedItemKeys(newItems, itemsResults);
  const succeededKeys = intersectSucceededItemKeys(newItems, itemsResults);
  const itemsSucceeded = succeededKeys.length;
  const itemsTerminallyFailed = markedSeen.length - itemsSucceeded;

  const pendingKeys = collectPendingItemKeys(newItems, itemsResults);

  const projectItem = (item: ParsedItem): {
    readonly key: string;
    readonly title: string;
    readonly meetingId: number | null;
  } => ({
    key: item.key,
    title: item.title,
    meetingId: null,
  });
  await _markSeenLoop(client, watcher, newItems, markedSeen, projectItem);
  const deferredKeys = await _deferUnresolvedLoop(
    client,
    watcher,
    newItems,
    [...markedSeen, ...pendingKeys],
    projectItem,
  );

  const finalReport: RunReport = {
    fetchKind: "items",
    items,
    newItems,
    meetings: _EMPTY_MEETINGS,
    testMeetings: _EMPTY_MEETINGS,
    newMeetings: _EMPTY_MEETINGS,
    actionResults: Object.freeze([...dispatched]),
    markedSeenKeys: markedSeen,
    deferredKeys,
    pendingKeys,
    itemsSucceeded,
    itemsTerminallyFailed,
    itemsSkipped,
    itemsPending: pendingKeys.length,
    itemFailures: aggregateItemFailures(allResults),
    meetingFailures: _EMPTY_MEETING_FAILURES,
    unresolvedMeetings: _EMPTY_UNRESOLVED_MEETINGS,
  };
  return Object.freeze(finalReport);
}
