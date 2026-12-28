import { SCORECARD_RUN_FRESH_HOURS } from "@councilalerts/civic-sources";

export const RECORDING_COUNT_DUE_HOURS: number = SCORECARD_RUN_FRESH_HOURS / 2;

export function recordingCountIsDue(countedAt: Date | null, nowMs: number): boolean {
  return countedAt === null || nowMs - countedAt.getTime() >= RECORDING_COUNT_DUE_HOURS * 3_600_000;
}
