import { type CategorySlug, ExtractQueuePriority, isMember } from "@councilalerts/shared";

export enum WatcherRunPriority {
  Scheduled = 0,
  Expedited = 1,
}

export enum MeetingRecordDocType {
  Agenda = "agenda",
  Minutes = "minutes",
  Packet = "packet",
}

export function isExpeditedRun(runPriority: number): boolean {
  if (runPriority === WatcherRunPriority.Expedited) return true;
  if (runPriority !== WatcherRunPriority.Scheduled) {
    throw new Error(
      `WATCHER_RUN_PRIORITY_UNKNOWN: run priority ${String(runPriority)} is neither ` +
        `${String(WatcherRunPriority.Scheduled)} (scheduled) nor ${String(WatcherRunPriority.Expedited)} (expedited)`,
    );
  }
  return false;
}

export function extractJobPriority(category: CategorySlug, runPriority: number): ExtractQueuePriority {
  if (isExpeditedRun(runPriority)) return ExtractQueuePriority.Expedited;
  const docType = category.slice(category.lastIndexOf(".") + 1);
  return isMember(docType, MeetingRecordDocType) ? ExtractQueuePriority.MeetingRecord : ExtractQueuePriority.Backfill;
}
