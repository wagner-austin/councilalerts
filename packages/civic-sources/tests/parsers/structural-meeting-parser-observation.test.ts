import { describe, expect, it } from "vitest";

import {
  listedRecording,
  SCORECARD_FLOOR_DATE,
  summarizeSharedArchiveObservation,
  summarizeSourceObservation,
} from "../../src/index.js";
import type { ListedRecording } from "../../src/index.js";
import { seeded } from "../_city-scorecard-facts.js";

interface Row {
  readonly date: string;
  readonly recording: string | null;
  readonly key: string;
}

const VIDEO = "https://test.granicus.com/player/clip/1";
const OTHER_VIDEO = "https://test.granicus.com/player/clip/2";
const EMPTY = "";

const dateOf = (row: Row): string => row.date;
const recordingOf = (row: Row): ListedRecording | null => listedRecording(row.recording, `granicus_clip_id:${row.key}`);

describe("summarizeSourceObservation", () => {
  it("counts every entry and reports the newest ISO date", () => {
    const entries = [
      { date: "2026-01-15" },
      { date: "2026-07-30" },
      { date: "2026-03-02" },
    ];
    expect(summarizeSourceObservation(entries, (e) => e.date, null)).toEqual({
      count: 3,

      candidateCount: 3,
      newestMeetingDate: "2026-07-30",
      sinceFloorCount: 3,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("counts a non-ISO date but never lets it become the newest", () => {

    const entries = [
      { date: "2026-01-15" },
      { date: "January 15, 2026" },
      { date: "" },
      { date: "2026" },
    ];
    expect(summarizeSourceObservation(entries, (e) => e.date, null)).toEqual({
      count: 4,
      candidateCount: 4,
      newestMeetingDate: "2026-01-15",
      sinceFloorCount: 1,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("reports a null newest date when nothing parsed", () => {
    const entries = [{ date: "TBD" }, { date: "" }];
    expect(summarizeSourceObservation(entries, (e) => e.date, null)).toEqual({
      count: 2,
      candidateCount: 2,
      newestMeetingDate: null,
      sinceFloorCount: 0,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("reports zero and null for an empty source", () => {
    expect(summarizeSourceObservation([], (e: { date: string }) => e.date, null)).toEqual({
      count: 0,
      candidateCount: 0,
      newestMeetingDate: null,
      sinceFloorCount: 0,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("names the recordings the listing shows on or after the floor, each beside its member, and no other row", () => {

    const rows: readonly Row[] = [
      { date: "2019-12-31", recording: VIDEO, key: "101" },
      { date: "2018-06-01", recording: null, key: "102" },
      { date: "TBD", recording: VIDEO, key: "103" },
      { date: "2020-01-01", recording: VIDEO, key: "104" },
      { date: "2023-05-09", recording: null, key: "105" },
      { date: "2024-08-13", recording: EMPTY, key: "106" },
      { date: "2026-11-18", recording: OTHER_VIDEO, key: "107" },
    ];
    expect(summarizeSourceObservation(rows, dateOf, recordingOf)).toEqual({
      count: 7,
      candidateCount: 7,
      newestMeetingDate: "2026-11-18",
      sinceFloorCount: 4,
      recordingsSinceFloor: [
        { member: "granicus_clip_id:104", recording: VIDEO },
        { member: "granicus_clip_id:107", recording: OTHER_VIDEO },
      ],
      unfiled: [],
    });
  });

  it("names each pair once, in code-point order of member and then of recording", () => {

    const rows: readonly Row[] = [
      { date: "2022-01-04", recording: VIDEO, key: "9" },
      { date: "2022-01-18", recording: OTHER_VIDEO, key: "10" },
      { date: "2022-01-18", recording: VIDEO, key: "10" },
      { date: "2022-01-18", recording: OTHER_VIDEO, key: "10" },
    ];
    expect(summarizeSourceObservation(rows, dateOf, recordingOf).recordingsSinceFloor).toEqual([
      { member: "granicus_clip_id:10", recording: VIDEO },
      { member: "granicus_clip_id:10", recording: OTHER_VIDEO },
      { member: "granicus_clip_id:9", recording: VIDEO },
    ]);
  });

  it("orders a member before a longer member it begins, whatever their recordings", () => {

    const rows: readonly Row[] = [
      { date: "2022-01-04", recording: "a-recording", key: "10" },
      { date: "2022-01-04", recording: "z-recording", key: "1" },
    ];
    expect(summarizeSourceObservation(rows, dateOf, recordingOf).recordingsSinceFloor).toEqual([
      { member: "granicus_clip_id:1", recording: "z-recording" },
      { member: "granicus_clip_id:10", recording: "a-recording" },
    ]);
  });

  it("reports an empty list, not null, for a listing that reads recordings and shows none", () => {
    const rows: readonly Row[] = [{ date: "2024-02-06", recording: null, key: "1" }];
    expect(summarizeSourceObservation(rows, dateOf, recordingOf).recordingsSinceFloor).toEqual([]);
  });
});

describe("summarizeSharedArchiveObservation", () => {
  it("keeps the pre-filter denominator alongside the kept count", () => {

    const matched = [
      { date: "2026-01-15" },
      { date: "2026-07-30" },
      { date: "2026-03-02" },
    ];
    expect(
      summarizeSharedArchiveObservation(matched, 7, (e) => e.date, null),
    ).toEqual({
      count: 3,
      candidateCount: 7,
      newestMeetingDate: "2026-07-30",
      sinceFloorCount: 3,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("allows a filter that rejected nothing", () => {
    const matched = [{ date: "2026-02-01" }];
    expect(
      summarizeSharedArchiveObservation(matched, 1, (e) => e.date, null),
    ).toEqual({
      count: 1,
      candidateCount: 1,
      newestMeetingDate: "2026-02-01",
      sinceFloorCount: 1,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("records a filter that rejected EVERY row", () => {

    expect(
      summarizeSharedArchiveObservation([], 500, (e: { date: string }) => e.date, null),
    ).toEqual({
      count: 0,
      candidateCount: 500,
      newestMeetingDate: null,
      sinceFloorCount: 0,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("counts a non-ISO date but never lets it become the newest", () => {
    const matched = [{ date: "2026-01-15" }, { date: "January 15, 2026" }];
    expect(
      summarizeSharedArchiveObservation(matched, 9, (e) => e.date, null),
    ).toEqual({
      count: 2,
      candidateCount: 9,
      newestMeetingDate: "2026-01-15",
      sinceFloorCount: 1,
      recordingsSinceFloor: null,
      unfiled: [],
    });
  });

  it("reads a day only when it is the whole text, at neither end padded", () => {

    const matched: readonly Row[] = [
      { date: "2021-06-01", recording: VIDEO, key: "201" },
      { date: "x2027-01-01", recording: VIDEO, key: "202" },
      { date: "2027-01-01x", recording: VIDEO, key: "203" },
    ];
    expect(summarizeSharedArchiveObservation(matched, 3, dateOf, recordingOf)).toEqual({
      count: 3,
      candidateCount: 3,
      newestMeetingDate: "2021-06-01",
      sinceFloorCount: 1,
      recordingsSinceFloor: [{ member: "granicus_clip_id:201", recording: VIDEO }],
      unfiled: [],
    });
  });

  it("names the recorded kept rows only, on or after the floor", () => {

    const matched: readonly Row[] = [
      { date: "2019-03-05", recording: VIDEO, key: "301" },
      { date: "2021-08-17", recording: null, key: "302" },
      { date: "2022-10-11", recording: EMPTY, key: "303" },
      { date: "2025-04-01", recording: OTHER_VIDEO, key: "304" },
    ];
    expect(summarizeSharedArchiveObservation(matched, 6, dateOf, recordingOf)).toEqual({
      count: 4,
      candidateCount: 6,
      newestMeetingDate: "2025-04-01",
      sinceFloorCount: 3,
      recordingsSinceFloor: [{ member: "granicus_clip_id:304", recording: OTHER_VIDEO }],
      unfiled: [],
    });
  });

  it("throws when the denominator is below the kept count", () => {

    expect(() =>
      summarizeSharedArchiveObservation(
        [{ date: "2026-01-15" }, { date: "2026-02-15" }],
        1,
        (e) => e.date,
        null,
      ),
    ).toThrow(RangeError);
    expect(() =>
      summarizeSharedArchiveObservation(
        [{ date: "2026-01-15" }, { date: "2026-02-15" }],
        1,
        (e) => e.date,
        null,
      ),
    ).toThrow(
      new RangeError(
        "summarizeSharedArchiveObservation: candidateCount 1 is below the matched count 2: the denominator " +
          "must be the PRE-filter listing size",
      ),
    );
  });
});

describe("the listed recordings, as a property over generated listings", () => {

  function referenceRecordings(rows: readonly Row[]): readonly ListedRecording[] {
    const floorMs = Date.parse(`${SCORECARD_FLOOR_DATE}T00:00:00.000Z`);
    const named: ListedRecording[] = [];
    for (const row of rows) {
      const ms = Date.parse(`${row.date}T00:00:00.000Z`);
      const member = `granicus_clip_id:${row.key}`;
      const recording = row.recording;
      if (
        !Number.isNaN(ms) &&
        new Date(ms).toISOString().slice(0, 10) === row.date &&
        ms >= floorMs &&
        recording !== null &&
        recording.length > 0 &&
        !named.some((pair) => pair.member === member && pair.recording === recording)
      ) {
        named.push({ member, recording });
      }
    }
    return named.sort((a, b) => byCodeUnits(a.member, b.member) || byCodeUnits(a.recording, b.recording));
  }

  function byCodeUnits(a: string, b: string): number {
    for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
      const difference = a.charCodeAt(index) - b.charCodeAt(index);
      if (difference !== 0) return difference;
    }
    return a.length - b.length;
  }

  const KEYS = ["1", "9", "10", "100", "A", "a"];

  function at<T>(values: readonly T[], index: number): T {
    const value = values[index];
    if (value === undefined) throw new Error(`index ${String(index)} is outside ${String(values.length)} values`);
    return value;
  }

  const RECORDINGS: readonly (string | null)[] = [VIDEO, OTHER_VIDEO, `${VIDEO}0`, "B", "a", EMPTY, null];

  const DATES = [
    "2019-12-31",
    "2020-01-01",
    "2020-01-02",
    "2017-07-04",
    "2024-02-29",
    "2026-11-24",
    "",
    "TBD",
    "2023",
    "x2021-03-04",
    "2021-03-04x",
  ];

  it("equals the reference, and its distinct members never exceed the meetings since the floor, for 300 listings", () => {
    const next = seeded(48_516);
    for (let trial = 0; trial < 300; trial += 1) {
      const rows: Row[] = [];
      const size = next(12);
      for (let index = 0; index < size; index += 1) {
        rows.push({
          date: at(DATES, next(DATES.length)),
          recording: at(RECORDINGS, next(RECORDINGS.length)),
          key: at(KEYS, next(KEYS.length)),
        });
      }
      const body = summarizeSourceObservation(rows, dateOf, recordingOf);
      const shared = summarizeSharedArchiveObservation(rows, rows.length + next(5), dateOf, recordingOf);
      const named = body.recordingsSinceFloor;
      expect(named).toEqual(referenceRecordings(rows));
      expect(shared.recordingsSinceFloor).toEqual(referenceRecordings(rows));
      if (named === null) throw new Error("a listing read for recordings named none");
      expect(new Set(named.map((pair) => pair.member)).size).toBeLessThanOrEqual(body.sinceFloorCount);
      expect(summarizeSourceObservation(rows, dateOf, null).recordingsSinceFloor).toBeNull();
    }
  });
});
