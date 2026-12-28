import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";
import {
  type RegisteredMeetingSource,
  resolveFloodControl,
} from "../../src/source-registry/types/flood-control.js";
import { type RegisteredWatcherSeed } from "../../src/source-registry/types/shapes.js";
import { type WatcherConfigSnapshot } from "../../src/source-registry/db-sync.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";

export function makeMeetingSource(
  overrides: Partial<RegisteredMeetingSource>,
): RegisteredMeetingSource {
  const base: RegisteredMeetingSource = {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: "testville-council-structural",
    sourceType: SourceType.GranicusStructural,
    sourceConfig: { granicusSubdomain: "testville", viewId: "68" },
    pollIntervalMinutes: 60,
    actions: [
      { type: "ingest_meeting", config: { platform: "granicus", jurisdiction: "testville" } },
    ],
    bodyName: "City Council",
    platform: MeetingPlatform.Granicus,
    viewId: 68,
    bodyType: "council",
  };
  return { ...base, ...overrides };
}

export function makeDocumentSource(
  overrides: Partial<RegisteredWatcherSeed>,
): RegisteredWatcherSeed {
  const base: RegisteredWatcherSeed = {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: "testville-council-videos",
    sourceType: SourceType.YoutubeChannel,
    sourceConfig: { channelId: "UCxyz" },
    pollIntervalMinutes: 360,
    actions: [
      { type: "transcribe_meeting", config: { bodySlug: "council", jurisdiction: "testville" } },
    ],
  };
  return { ...base, ...overrides };
}

export function makeSnapshotFromSource(
  source: RegisteredWatcherSeed,
  overrides: Partial<WatcherConfigSnapshot> = {},
): WatcherConfigSnapshot {

  const floodControl = resolveFloodControl(source);
  const base: WatcherConfigSnapshot = {
    tenantId: source.tenantId,
    name: source.watcherName,
    sourceType: source.sourceType,
    sourceConfig: source.sourceConfig,
    pollIntervalMinutes: source.pollIntervalMinutes,
    actions: source.actions.map((a) => ({ type: a.type, config: a.config })),
    bootstrapMaxAgeDays: floodControl.bootstrapMaxAgeDays,
    dispatchMaxPerRun: floodControl.dispatchMaxPerRun,
  };
  return { ...base, ...overrides };
}
