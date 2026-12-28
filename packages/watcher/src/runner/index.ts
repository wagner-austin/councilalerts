import {
  getHeldMeetingLinksForBody,
  getKnownPlatformKeysForBody,
  getPlatformKeysAwaitingMinutesForBody,
  getWholeRenderRefusedSources,
  HeldMeetingLink,
  resolveTargetedMeetingsByPlatformKeys,
  type ResolveTargetedMeetingsResult,
  selectNewestRecordingCountAt,
  SETTLED_MEETING_SINCE_DAYS,
  withTenantTransaction,
  type WatcherConfig,
} from "@councilalerts/db";
import { archiveFloorDateForWatcher } from "@councilalerts/civic-sources";
import { isMember, PUBLISHED_JURISDICTIONS, SourceType } from "@councilalerts/shared";
import type { WatcherClient } from "../hooks/index.js";
import type { ParserContext, ProcessParserDeps } from "../parsers/registry.js";
import type { ActionContext } from "../actions/types/index.js";
import { getParser } from "../parsers/registry.js";
import { recordingCountIsDue } from "./recording-count.js";
import type {
  DispatchRunOptions,
  DryRunOptions,
  RunReport,
} from "./types.js";
import { _runItemsWatcher } from "./run-items.js";
import { _runMeetingsWatcher } from "./run-meetings.js";
import { resolveScheduledBodyBinding } from "./scheduled-horizon.js";
import {
  parseTargetedRedriveKeys,
  resolveTargetBody,
  subtractPlatformKeys,
} from "./targeted-redrive.js";
import type { SourceObservation } from "@councilalerts/civic-sources";

export type {
  BootstrapFilterResult,
} from "./bootstrap-filter.js";
export {
  applyBootstrapFilters,
  applyBootstrapFiltersMeetings,
  readItemDate,
  readMeetingDate,
} from "./bootstrap-filter.js";
export type {
  DispatchRunOptions,
  DispatchedItemsActionResult,
  DispatchedMeetingsActionResult,
  DryRunOptions,
  RunReport,
} from "./types.js";
export {
  assertExhaustiveItemPartition,
  collectPendingItemKeys,
  intersectResolvedItemKeys,
  intersectSucceededItemKeys,
} from "./item-resolution.js";
export {
  aggregateItemFailures,
  formatPerItemFailures,
  formatPerMeetingFailures,
  formatRunFailures,
} from "./failure-format.js";
export { RunFailureClass } from "./failure-class.js";
export type { RunCounts, RunOutcome } from "./recorded-run.js";
export { recordOutcome, runOutcome } from "./recorded-run.js";
export {
  diagnoseUnresolvedMeetings,
  formatUnresolvedMeetings,
} from "./unresolved.js";
export {
  describeDroppedTestMeetings,
  partitionTestMeetings,
} from "./test-meetings.js";
export {
  ingestionTierForWatcher,
  projectMeetingsForScheduleTier,
  ScheduleTierActionForbiddenError,
} from "./schedule-tier.js";
export type { TestMeetingPartition } from "./test-meetings.js";
export type {
  UnresolvedActionBlock,
  UnresolvedMeeting,
} from "./unresolved.js";

export async function runWatcher(
  watcher: WatcherConfig,
  client: WatcherClient,
  parserDeps: ProcessParserDeps,
  actionCtx: ActionContext,
  options: DryRunOptions | DispatchRunOptions,
): Promise<RunReport> {
  if (!isMember(watcher.sourceType, SourceType)) {
    throw new Error(`Unknown source type: ${watcher.sourceType}`);
  }
  const parser = getParser(watcher.sourceType);
  let targetedKeys: readonly string[] | null = null;
  if (options.redrivePlatformKeys !== undefined) {
    if (options.redrive !== true) {
      throw new Error(
        `runWatcher(${watcher.name}): TARGETED_REDRIVE_REQUIRES_REDRIVE: redrivePlatformKeys requires redrive=true`,
      );
    }
    if (parser.kind !== "meetings") {
      throw new Error(
        `runWatcher(${watcher.name}): TARGETED_REDRIVE_MEETINGS_ONLY: redrivePlatformKeys is supported only on meetings-kind watchers`,
      );
    }
    targetedKeys = parseTargetedRedriveKeys(
      options.redrivePlatformKeys,
      watcher.dispatchMaxPerRun,
    );
  }
  if (parser.kind === "meetings") {
    let resolvedTargets: ResolveTargetedMeetingsResult | null = null;
    if (targetedKeys !== null) {
      const targetBody = resolveTargetBody(watcher.sourceConfig, watcher.name);
      const resolved = await withTenantTransaction(
        actionCtx.pool,
        watcher.tenantId,
        (txClient) =>
          resolveTargetedMeetingsByPlatformKeys(txClient, {
            tenantId: watcher.tenantId,
            jurisdiction: targetBody.jurisdiction,
            bodySlug: targetBody.bodySlug,
            platformKeys: targetedKeys,
          }),
      );
      if (!resolved.ok) {
        throw new Error(
          `runWatcher(${watcher.name}): resolveTargetedMeetings for ${targetBody.jurisdiction}.${targetBody.bodySlug} failed: ${resolved.error}`,
        );
      }
      if (resolved.value.missingKeys.length > 0) {
        throw new Error(
          `TARGETED_REDRIVE_UNSTORED_KEYS: watcher "${watcher.name}" has no stored mtg_platform_keys row for ${resolved.value.missingKeys.join(", ")}`,
        );
      }
      resolvedTargets = resolved.value;
    }

    let sourceObservation: SourceObservation | undefined;
    let observedListingKeys: ReadonlySet<string> | null = null;
    const scheduledBinding = resolveScheduledBodyBinding(
      watcher.name,
      actionCtx.clock.nowMs(),
      actionCtx.sourceRegistry,
      PUBLISHED_JURISDICTIONS,
      actionCtx.jurisdictionTimeZones,
    );
    const effectiveArchiveFloorDate =
      scheduledBinding !== null && scheduledBinding.ingestionTier === "schedule"
        ? scheduledBinding.horizon.today
        : archiveFloorDateForWatcher(actionCtx.sourceRegistry, watcher.name);

    const heldLinks = async (
      hook: string,
      jurisdiction: string,
      bodySlug: string,
      link: HeldMeetingLink,
    ): Promise<ReadonlyMap<string, string>> => {
      const result = await withTenantTransaction(actionCtx.pool, watcher.tenantId, (txClient) =>
        getHeldMeetingLinksForBody(txClient, { tenantId: watcher.tenantId, jurisdiction, bodySlug, link }),
      );
      if (!result.ok) {
        throw new Error(`runWatcher(${watcher.name}): ${hook} for ${jurisdiction}.${bodySlug} failed: ${result.error}`);
      }
      return result.value;
    };
    const parserCtx: ParserContext = {
      ...parserDeps,

      archiveFloorDate: effectiveArchiveFloorDate,
      scheduledHorizon: scheduledBinding === null ? null : scheduledBinding.horizon,
      ingestionTier: scheduledBinding === null ? null : scheduledBinding.ingestionTier,
      reportObservedListingKeys: (keys: ReadonlySet<string>): void => {
        observedListingKeys = keys;
      },
      getKnownPlatformKeys: async (
        jurisdiction: string,
        bodySlug: string,
        observed: SourceObservation,
      ): Promise<ReadonlySet<string>> => {

        sourceObservation = observed;

        if (resolvedTargets === null && options.redrive === true) {
          return new Set<string>();
        }
        const result = await withTenantTransaction(
          actionCtx.pool,
          watcher.tenantId,
          (txClient) =>
            getKnownPlatformKeysForBody(txClient, {
              tenantId: watcher.tenantId,
              jurisdiction,
              bodySlug,

              sinceDays: SETTLED_MEETING_SINCE_DAYS,
            }),
        );
        if (!result.ok) {
          throw new Error(
            `runWatcher(${watcher.name}): getKnownPlatformKeys for ${jurisdiction}.${bodySlug} failed: ${result.error}`,
          );
        }
        return resolvedTargets === null
          ? result.value
          : subtractPlatformKeys(result.value, resolvedTargets.allStoredKeys);
      },
      getPlatformKeysAwaitingMinutes: async (
        jurisdiction: string,
        bodySlug: string,
      ): Promise<ReadonlySet<string>> => {
        if (resolvedTargets !== null) {
          return new Set<string>();
        }

        const result = await withTenantTransaction(
          actionCtx.pool,
          watcher.tenantId,
          (txClient) =>
            getPlatformKeysAwaitingMinutesForBody(txClient, {
              tenantId: watcher.tenantId,
              jurisdiction,
              bodySlug,
            }),
        );
        if (!result.ok) {
          throw new Error(
            `runWatcher(${watcher.name}): getPlatformKeysAwaitingMinutes for ${jurisdiction}.${bodySlug} failed: ${result.error}`,
          );
        }
        return result.value;
      },
      getHeldMinutesUrls: (jurisdiction: string, bodySlug: string) =>
        heldLinks("getHeldMinutesUrls", jurisdiction, bodySlug, HeldMeetingLink.Minutes),
      getHeldRecordingUrls: (jurisdiction: string, bodySlug: string) =>
        heldLinks("getHeldRecordingUrls", jurisdiction, bodySlug, HeldMeetingLink.Recording),
      recordingCountDue: async (): Promise<boolean> => {
        if (resolvedTargets !== null) {
          return false;
        }
        const result = await withTenantTransaction(actionCtx.pool, watcher.tenantId, (txClient) =>
          selectNewestRecordingCountAt(txClient, { watcherId: watcher.id }),
        );
        if (!result.ok) {
          throw new Error(`runWatcher(${watcher.name}): recordingCountDue failed: ${result.error}`);
        }
        return recordingCountIsDue(result.value, actionCtx.clock.nowMs());
      },
      getWholeRenderRefusals: async (urls: readonly string[]): Promise<ReadonlySet<string>> => {
        const result = await withTenantTransaction(
          actionCtx.pool,
          watcher.tenantId,
          (txClient) => getWholeRenderRefusedSources(txClient, { tenantId: watcher.tenantId, sources: urls }),
        );
        if (!result.ok) {
          throw new Error(
            `runWatcher(${watcher.name}): getWholeRenderRefusals for ${String(urls.length)} documents failed: ${result.error}`,
          );
        }
        return result.value;
      },
    };
    return _runMeetingsWatcher(
      watcher,
      () => parser.fn(watcher.sourceConfig, parserCtx),
      client,
      actionCtx,
      options,

      () => sourceObservation,
      scheduledBinding,
      () => observedListingKeys,
      resolvedTargets,
    );
  }
  return _runItemsWatcher(
    watcher,
    () => parser.fn(watcher.sourceConfig, parserDeps),
    client,
    actionCtx,
    options,
  );
}
