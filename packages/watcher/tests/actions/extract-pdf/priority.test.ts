import { describe, expect, it } from "vitest";
import { CategorySlug, ExtractQueuePriority } from "@councilalerts/shared";

import { WatcherRunPriority, extractJobPriority } from "../../../src/actions/extract-pdf/priority.js";

const RECORDS = [CategorySlug.IrvineCouncilAgenda, CategorySlug.IrvineCouncilMinutes];

describe("extractJobPriority", () => {
  it("puts a scheduled run's agenda and minutes at the meeting-record level", () => {
    expect(RECORDS.map((category) => extractJobPriority(category, WatcherRunPriority.Scheduled))).toEqual([
      ExtractQueuePriority.MeetingRecord,
      ExtractQueuePriority.MeetingRecord,
    ]);
  });

  it("keeps a scheduled run's attachment at backfill", () => {
    expect(extractJobPriority(CategorySlug.IrvineCouncilAttachment, WatcherRunPriority.Scheduled)).toBe(
      ExtractQueuePriority.Backfill,
    );
  });

  it("puts every job of an expedited run, record or attachment, at the expedited level", () => {
    expect(
      [...RECORDS, CategorySlug.IrvineCouncilAttachment].map((category) =>
        extractJobPriority(category, WatcherRunPriority.Expedited),
      ),
    ).toEqual([
      ExtractQueuePriority.Expedited,
      ExtractQueuePriority.Expedited,
      ExtractQueuePriority.Expedited,
    ]);
  });

  it("refuses a run priority that is neither scheduled nor expedited", () => {
    expect(() => extractJobPriority(CategorySlug.IrvineCouncilAgenda, 2)).toThrow(
      "WATCHER_RUN_PRIORITY_UNKNOWN: run priority 2 is neither 0 (scheduled) nor 1 (expedited)",
    );
  });
});
