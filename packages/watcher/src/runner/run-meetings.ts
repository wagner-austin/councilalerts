import type { WatcherConfig } from "@councilalerts/db";
import { archiveFloorDateForWatcher } from "@councilalerts/civic-sources";
import type { ParsedMeeting, SourceObservation, TranscriptionSource } from "@councilalerts/civic-sources";
import type { WatcherClient } from "../hooks/index.js";
import type { ParsedItem } from "../parsers/registry.js";
import type {
  ActionContext,
  IngestMeetingActionResult,
} from "../actions/types/index.js";
import { getAction } from "../actions/registry.js";
import {
  collectListedNotices,
  fingerprintParsedMeeting,
  meetingIdentityKey,
} from "../actions/ingest-meeting/index.js";
import { getMeetingsToItemsProjector } from "../projectors/index.js";
import type { MeetingsToItemsProjector } from "../projectors/index.js";
import {
  _EMPTY_DISPATCHED,
  _EMPTY_ITEM_FAILURES,
  _EMPTY_ITEMS,
  _EMPTY_KEYS,
  _EMPTY_MEETING_FAILURES,
  _EMPTY_UNRESOLVED_MEETINGS,
} from "./types.js";
import type {
  DispatchRunOptions,
  DispatchedItemsActionResult,
  DispatchedMeetingsActionResult,
  DryRunOptions,
  RunReport,
} from "./types.js";
import { applyBootstrapFiltersMeetings } from "./bootstrap-filter.js";
import { assertExhaustiveItemPartition } from "./item-resolution.js";
import { diagnoseUnresolvedMeetings, partitionPendingMeetings } from "./unresolved.js";
import type { ProjectedSubAction } from "./unresolved.js";
import { aggregateItemFailures } from "./failure-format.js";
import { _deferUnresolvedLoop, _markSeenLoop } from "./mark-seen.js";
import { readSeenState } from "./seen-state.js";
import { partitionTestMeetings } from "./test-meetings.js";
import {
  retireScheduledForBody,
  type ScheduledBodyBinding,
} from "./scheduled-horizon.js";
import {
  projectMeetingsForScheduleTier,
  ScheduleTierActionForbiddenError,
} from "./schedule-tier.js";
import type { ResolveTargetedMeetingsResult } from "@councilalerts/db";
import {
  assertAllTargetsPresent,
  selectTargetedMeetings,
} from "./targeted-redrive.js";

const _NO_SEEN_FINGERPRINTS: ReadonlySet<string> = new Set<string>();

function _indexProjection(
  meetings: readonly ParsedMeeting[],
  projector: MeetingsToItemsProjector,
  actionConfig: Readonly<Record<string, unknown>>,
  source: TranscriptionSource,
): {
  readonly items: readonly ParsedItem[];
  readonly projection: ReadonlyMap<string, readonly string[]>;
} {
  const projection = new Map<string, readonly string[]>();
  const allItems: ParsedItem[] = [];
  for (const meeting of meetings) {
    const fp = fingerprintParsedMeeting(meeting);
    for (const item of projector([meeting], actionConfig, source)) {
      const fingerprints = projection.get(item.key);
      if (fingerprints === undefined) {
        projection.set(item.key, Object.freeze([fp]));
        allItems.push(item);
      } else if (!fingerprints.includes(fp)) {
        projection.set(item.key, Object.freeze([...fingerprints, fp]));
      }
    }
  }
  return {
    items: Object.freeze(allItems),
    projection,
  };
}

function _meetingsWithEveryKey(
  projection: ReadonlyMap<string, readonly string[]>,
  settled: ReadonlySet<string>,
): { readonly complete: ReadonlySet<string>; readonly projected: ReadonlySet<string> } {
  const projected = new Set<string>();
  const incomplete = new Set<string>();
  for (const [itemKey, fingerprints] of projection.entries()) {
    for (const fp of fingerprints) {
      projected.add(fp);
      if (!settled.has(itemKey)) {
        incomplete.add(fp);
      }
    }
  }
  return {
    complete: new Set([...projected].filter((fp) => !incomplete.has(fp))),
    projected,
  };
}

function _intersectResolvedMeetings(
  newMeetings: readonly ParsedMeeting[],
  ingestResult: IngestMeetingActionResult,
  subActions: readonly ProjectedSubAction[],
): readonly string[] {
  const ingestedSet = new Set<string>(ingestResult.succeededFingerprints);
  const terminallyFailedSet = new Set<string>(
    ingestResult.terminallyFailedFingerprints,
  );
  const perActionResolved: ReadonlySet<string>[] = subActions.map((sa) => {
    const { complete, projected } = _meetingsWithEveryKey(
      sa.projection,
      new Set<string>([...sa.result.succeededItemKeys, ...sa.result.terminallyFailedItemKeys]),
    );
    const resolved = new Set<string>(complete);

    for (const meeting of newMeetings) {
      const fp = fingerprintParsedMeeting(meeting);
      if (!projected.has(fp)) {
        resolved.add(fp);
      }
    }
    return resolved;
  });
  const resolved: string[] = [];
  for (const meeting of newMeetings) {
    const fp = fingerprintParsedMeeting(meeting);

    if (terminallyFailedSet.has(fp)) {
      resolved.push(fp);
      continue;
    }
    if (!ingestedSet.has(fp)) continue;
    if (perActionResolved.every((set) => set.has(fp))) {
      resolved.push(fp);
    }
  }
  return Object.freeze(resolved);
}

function _intersectSucceededMeetings(
  newMeetings: readonly ParsedMeeting[],
  ingestResult: IngestMeetingActionResult,
  subActions: readonly ProjectedSubAction[],
): readonly string[] {
  const ingestedSet = new Set<string>(ingestResult.succeededFingerprints);
  const perActionFullySucceeded: ReadonlySet<string>[] = subActions.map((sa) => {

    const accountedForItemKeys = new Set<string>(sa.result.succeededItemKeys);
    if (sa.result.type === "extract_pdf") {
      for (const key of sa.result.ineligibleItemKeys) {
        accountedForItemKeys.add(key);
      }
    }
    const { complete, projected } = _meetingsWithEveryKey(sa.projection, accountedForItemKeys);
    const succeeded = new Set<string>(complete);
    for (const meeting of newMeetings) {
      const fp = fingerprintParsedMeeting(meeting);
      if (!projected.has(fp)) {
        succeeded.add(fp);
      }
    }
    return succeeded;
  });
  const succeeded: string[] = [];
  for (const meeting of newMeetings) {
    const fp = fingerprintParsedMeeting(meeting);
    if (!ingestedSet.has(fp)) continue;
    if (perActionFullySucceeded.every((set) => set.has(fp))) {
      succeeded.push(fp);
    }
  }
  return Object.freeze(succeeded);
}

export async function _runMeetingsWatcher(
  watcher: WatcherConfig,
  parserFetch: () => Promise<readonly ParsedMeeting[]>,
  client: WatcherClient,
  actionCtx: ActionContext,
  options: DryRunOptions | DispatchRunOptions,
  readSourceObservation: () => SourceObservation | undefined,
  scheduledBinding: ScheduledBodyBinding | null,
  readObservedListingKeys: () => ReadonlySet<string> | null,
  resolvedTargets: ResolveTargetedMeetingsResult | null,
): Promise<RunReport> {
  const rawParsed = await parserFetch();
  const { kept: rawMeetings, testMeetings } = partitionTestMeetings(rawParsed);
  const isScheduleTier =
    scheduledBinding !== null && scheduledBinding.ingestionTier === "schedule";
  const allMeetings = isScheduleTier
    ? projectMeetingsForScheduleTier(rawMeetings, scheduledBinding.horizon)
    : rawMeetings;
  const meetings =
    resolvedTargets === null
      ? allMeetings
      : selectTargetedMeetings(allMeetings, resolvedTargets.allStoredKeys);

  const observation = readSourceObservation();
  const { seenKeys, isFirstPoll } = await readSeenState(watcher, client);

  const seenFingerprints: ReadonlySet<string> =
    options.redrive === true ? _NO_SEEN_FINGERPRINTS : seenKeys;
  const dedupedMeetings = meetings.filter((meeting) => {
    const fp = fingerprintParsedMeeting(meeting);
    return !seenFingerprints.has(fp);
  });
  const archiveFloorDate = isScheduleTier
    ? scheduledBinding.horizon.today
    : archiveFloorDateForWatcher(actionCtx.sourceRegistry, watcher.name);
  const { kept: newMeetings, skipped: itemsSkipped } =
    applyBootstrapFiltersMeetings(
      dedupedMeetings,
      watcher.bootstrapMaxAgeDays,
      watcher.dispatchMaxPerRun,
      actionCtx.clock.nowMs(),
      resolvedTargets === null ? isFirstPoll : false,
      archiveFloorDate,
    );
  if (resolvedTargets !== null) {
    assertAllTargetsPresent(
      resolvedTargets.meetings,
      {
        rawParsed,
        testMeetings,
        afterScheduleTier: allMeetings,
        afterFilters: newMeetings,
        archiveFloorDate,
        dispatchMaxPerRun: watcher.dispatchMaxPerRun,
      },
      watcher.name,
    );
  }

  if (options.dryRun) {
    const dryReport: RunReport = {
      fetchKind: "meetings",
      items: _EMPTY_ITEMS,
      newItems: _EMPTY_ITEMS,
      meetings,
      testMeetings,
      newMeetings,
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

      ...(observation === undefined ? {} : { sourceObservation: observation }),
    };
    return Object.freeze(dryReport);
  }

  if (isScheduleTier) {
    for (const action of watcher.actions) {
      if (action.type !== "ingest_meeting") {
        throw new ScheduleTierActionForbiddenError(watcher.name, action.type);
      }
    }
  }

  const { listedNotices, protectedNoticeUrlsByGroup } =
    collectListedNotices(allMeetings);

  let ingestResult: IngestMeetingActionResult | null = null;
  const subActions: ProjectedSubAction[] = [];
  const dispatched: (DispatchedItemsActionResult | DispatchedMeetingsActionResult)[] = [];
  for (const action of watcher.actions) {
    const handler = getAction(action.type);
    if (handler.kind === "meetings") {
      const meetingsResult = await handler.fn(
        {
          watcher,
          meetings: newMeetings,
          tenantId: watcher.tenantId,
          actionConfig: action.config,
          watcherRunId: options.runId,
          priority: options.priority,
          protectedNoticeUrlsByGroup,
          ...(resolvedTargets === null ? { listedNotices } : {}),
        },
        actionCtx,
      );
      ingestResult = meetingsResult;
      dispatched.push({ kind: "meetings", result: meetingsResult });
    } else if (handler.kind === "body") {
      if (resolvedTargets !== null) {
        continue;
      }
      const result = await handler.fn({
        watcher, items: _EMPTY_ITEMS, actionConfig: action.config,
        watcherRunId: options.runId, priority: options.priority,
      }, actionCtx);
      assertExhaustiveItemPartition(watcher.name, result, _EMPTY_ITEMS);
      dispatched.push({ kind: "items", result });
    } else {
      const projector = getMeetingsToItemsProjector(action.type);
      const { items: projectedItems, projection } = _indexProjection(
        newMeetings,
        projector,
        action.config,
        watcher,
      );
      const itemsResult = await handler.fn(
        {
          watcher,
          items: projectedItems,
          actionConfig: action.config,
          watcherRunId: options.runId,
          priority: options.priority,
        },
        actionCtx,
      );

      assertExhaustiveItemPartition(watcher.name, itemsResult, projectedItems);
      subActions.push({ result: itemsResult, projection });
      dispatched.push({ kind: "items", result: itemsResult });
    }
  }

  if (ingestResult === null) {
    throw new Error(
      `runWatcher(${watcher.name}): meetings-kind parser configured without an ingest_meeting action — meetings-kind watchers must include exactly one meetings-kind action.`,
    );
  }

  if (scheduledBinding !== null && resolvedTargets === null) {
    await retireScheduledForBody(
      actionCtx.pool,
      watcher.tenantId,
      watcher.name,
      scheduledBinding,
      readObservedListingKeys(),
    );
  }

  const markedSeenFingerprints = _intersectResolvedMeetings(
    newMeetings,
    ingestResult,
    subActions,
  );

  const diagnosed = diagnoseUnresolvedMeetings(
    newMeetings.map((meeting) => ({
      meeting,
      fingerprint: fingerprintParsedMeeting(meeting),
    })),
    ingestResult.succeededFingerprints,
    subActions,
    markedSeenFingerprints,
  );

  const { pending: pendingKeys, open: unresolvedMeetings } =
    partitionPendingMeetings(diagnosed);
  const succeededFingerprints = _intersectSucceededMeetings(
    newMeetings,
    ingestResult,
    subActions,
  );
  const itemsSucceeded = succeededFingerprints.length;
  const itemsTerminallyFailed = markedSeenFingerprints.length - itemsSucceeded;
  const projectMeeting = (meeting: ParsedMeeting): {
    readonly key: string;
    readonly title: string;
    readonly meetingId: number | null;
  } => ({
    key: fingerprintParsedMeeting(meeting),
    title: meeting.name,

    meetingId:
      ingestResult.resolvedMeetingIds.get(meetingIdentityKey(meeting)) ??
      null,
  });
  await _markSeenLoop(
    client,
    watcher,
    newMeetings,
    [...markedSeenFingerprints, ...pendingKeys],
    projectMeeting,
  );

  const deferredKeys = await _deferUnresolvedLoop(
    client,
    watcher,
    newMeetings,
    [...markedSeenFingerprints, ...pendingKeys],
    projectMeeting,
  );

  const aggregatedItemFailures = aggregateItemFailures(
    dispatched.filter((action) => action.kind === "items").map((action) => action.result),
  );

  const finalReport: RunReport = {
    fetchKind: "meetings",
    items: _EMPTY_ITEMS,
    newItems: _EMPTY_ITEMS,
    meetings,
    testMeetings,
    newMeetings,
    actionResults: Object.freeze([...dispatched]),
    markedSeenKeys: markedSeenFingerprints,
    deferredKeys,
    pendingKeys,
    itemsSucceeded,
    itemsTerminallyFailed,
    itemsSkipped,
    itemsPending: pendingKeys.length,
    itemFailures: aggregatedItemFailures,
    meetingFailures: ingestResult.failures,
    unresolvedMeetings,
    ...(observation === undefined ? {} : { sourceObservation: observation }),
  };
  return Object.freeze(finalReport);
}
