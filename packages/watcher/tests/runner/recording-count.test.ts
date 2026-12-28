import { describe, expect, it } from "vitest";

import { RECORDING_COUNT_DUE_HOURS, recordingCountIsDue } from "../../src/runner/recording-count.js";

const HOUR_MS = 3_600_000;
const NOW = Date.parse("2026-11-24T12:00:00.000Z");

describe("recordingCountIsDue", () => {
  it("is due at half the scorecard's 48-hour window, 24 hours", () => {
    expect(RECORDING_COUNT_DUE_HOURS).toBe(24);
  });

  it("is due for a watcher never counted, and from exactly 24 hours after its newest count on", () => {
    expect(recordingCountIsDue(null, NOW)).toBe(true);
    expect(recordingCountIsDue(new Date(NOW - 24 * HOUR_MS), NOW)).toBe(true);
    expect(recordingCountIsDue(new Date(NOW - 30 * HOUR_MS), NOW)).toBe(true);
  });

  it("is not due a millisecond short of 24 hours, nor for a count just taken", () => {
    expect(recordingCountIsDue(new Date(NOW - 24 * HOUR_MS + 1), NOW)).toBe(false);
    expect(recordingCountIsDue(new Date(NOW), NOW)).toBe(false);
  });
});
