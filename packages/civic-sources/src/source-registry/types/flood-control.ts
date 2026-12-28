import type { MeetingPlatform } from "@councilalerts/shared";
import type {
  RegisteredWatcherSeed,
} from "./shapes.js";

const WATCHER_BOOTSTRAP_MAX_AGE_DAYS_DEFAULT: number = 90;

const WATCHER_DISPATCH_MAX_PER_RUN_DEFAULT: number = 100;

interface ResolvedFloodControl {
  readonly bootstrapMaxAgeDays: number | null;
  readonly dispatchMaxPerRun: number | null;
}

export function resolveFloodControl(
  seed: RegisteredWatcherSeed,
): ResolvedFloodControl {
  return {
    bootstrapMaxAgeDays:
      seed.bootstrapMaxAgeDays === undefined
        ? WATCHER_BOOTSTRAP_MAX_AGE_DAYS_DEFAULT
        : seed.bootstrapMaxAgeDays,
    dispatchMaxPerRun:
      seed.dispatchMaxPerRun === undefined
        ? WATCHER_DISPATCH_MAX_PER_RUN_DEFAULT
        : seed.dispatchMaxPerRun,
  };
}

export interface RegisteredMeetingSource extends RegisteredWatcherSeed {

  readonly bodyName: string;

  readonly platform: MeetingPlatform;

  readonly viewId: number | null;

  readonly bodyType: string;

  readonly meetingRecencyAlertDays?: number | null;
}

export const MEETING_RECENCY_ALERT_DAYS_DEFAULT: number = 90;

export function resolveMeetingRecencyAlertDays(
  source: RegisteredMeetingSource,
): number | null {
  return source.meetingRecencyAlertDays === undefined
    ? MEETING_RECENCY_ALERT_DAYS_DEFAULT
    : source.meetingRecencyAlertDays;
}
