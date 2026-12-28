import { describe, expect, it } from "vitest";

import { WatcherRunPriority } from "../../../src/actions/extract-pdf/priority.js";
import {
  TranscribeQueuePriority,
  TranscribeSubmitter,
  transcribeJobPriority,
} from "../../../src/actions/transcribe-meeting/priority.js";

describe("transcribeJobPriority", () => {
  it("puts a scheduled poll's new meeting at 0 and the redrive's backlog one level below it", () => {
    expect([
      transcribeJobPriority(TranscribeSubmitter.Poll, WatcherRunPriority.Scheduled),
      transcribeJobPriority(TranscribeSubmitter.Redrive, WatcherRunPriority.Scheduled),
    ]).toEqual([0, -1]);
  });

  it("puts every job of an expedited run, new or backlog, at 1", () => {
    expect([
      transcribeJobPriority(TranscribeSubmitter.Poll, WatcherRunPriority.Expedited),
      transcribeJobPriority(TranscribeSubmitter.Redrive, WatcherRunPriority.Expedited),
    ]).toEqual([1, 1]);
  });

  it("orders the levels so a claim takes an expedited job, then a new meeting, then the backlog", () => {
    const claimed = [TranscribeQueuePriority.Backfill, TranscribeQueuePriority.Expedited, TranscribeQueuePriority.NewMeeting].sort(
      (a, b) => b - a,
    );
    expect(claimed).toEqual([TranscribeQueuePriority.Expedited, TranscribeQueuePriority.NewMeeting, TranscribeQueuePriority.Backfill]);
  });

  it("refuses a run priority that is neither scheduled nor expedited", () => {
    expect(() => transcribeJobPriority(TranscribeSubmitter.Redrive, 2)).toThrow(
      "WATCHER_RUN_PRIORITY_UNKNOWN: run priority 2 is neither 0 (scheduled) nor 1 (expedited)",
    );
  });
});
