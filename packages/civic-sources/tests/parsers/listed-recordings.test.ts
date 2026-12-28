import { describe, expect, it } from "vitest";

import {
  decodeListedRecording,
  encodeListedRecording,
  listedRecording,
  recordedRunColumns,
} from "../../src/index.js";
import type { ListedRecording } from "../../src/index.js";
import { seeded } from "../_city-scorecard-facts.js";

const CLIP_367 = "https://fountainvalley.granicus.com/MediaPlayer.php?view_id=1&clip_id=367";
const EVENT_2568 = "civicclerk_event_id:2568";

describe("listedRecording", () => {
  it("is the recording beside its member for a non-empty recording, and null for an empty or absent one", () => {
    expect([
      listedRecording(CLIP_367, EVENT_2568),
      listedRecording("", EVENT_2568),
      listedRecording(null, EVENT_2568),
    ]).toEqual([{ member: EVENT_2568, recording: CLIP_367 }, null, null]);
  });
});

describe("recordedRunColumns", () => {
  it("names each member once in code-point order, and writes every pair as listed in its JSON form", () => {

    const recordings: readonly ListedRecording[] = [
      { member: "civicclerk_event_id:9", recording: CLIP_367 },
      { member: "civicclerk_event_id:10", recording: CLIP_367 },
      { member: "civicclerk_event_id:10", recording: `${CLIP_367}&x=1` },
    ];
    expect(recordedRunColumns(recordings)).toEqual({
      members: ["civicclerk_event_id:10", "civicclerk_event_id:9"],
      recordings:
        '[{"member":"civicclerk_event_id:9","recording":"https://fountainvalley.granicus.com/MediaPlayer.php?view_id=1&clip_id=367"},' +
        '{"member":"civicclerk_event_id:10","recording":"https://fountainvalley.granicus.com/MediaPlayer.php?view_id=1&clip_id=367"},' +
        '{"member":"civicclerk_event_id:10","recording":"https://fountainvalley.granicus.com/MediaPlayer.php?view_id=1&clip_id=367&x=1"}]',
    });
  });

  it("is empty for none listed, and null in both columns for a listing that does not say", () => {
    expect([recordedRunColumns([]), recordedRunColumns(null)]).toEqual([
      { members: [], recordings: "[]" },
      { members: null, recordings: null },
    ]);
  });
});

describe("encodeListedRecording", () => {
  it("writes the member and the recording under their own names", () => {
    expect(encodeListedRecording({ member: EVENT_2568, recording: CLIP_367 })).toEqual({
      member: "civicclerk_event_id:2568",
      recording: "https://fountainvalley.granicus.com/MediaPlayer.php?view_id=1&clip_id=367",
    });
  });
});

describe("decodeListedRecording", () => {
  const encoded = (overrides: Record<string, unknown>): Record<string, unknown> => ({
    member: EVENT_2568,
    recording: CLIP_367,
    ...overrides,
  });

  it("reads Fountain Valley's event 2568 and its recording", () => {
    expect(decodeListedRecording(encoded({}), "listed")).toEqual({ member: EVENT_2568, recording: CLIP_367 });
  });

  it("reads a member whose value holds a colon, as a platform key value can", () => {
    expect(decodeListedRecording(encoded({ member: "laserfiche_meeting_folder:a:b" }), "listed").member).toBe(
      "laserfiche_meeting_folder:a:b",
    );
  });

  it("refuses a member or recording that is no string, a member not key_type:key_value and an empty recording, naming the field", () => {
    expect(() => decodeListedRecording(encoded({ member: 2568 }), "listed[0]")).toThrow("listed[0].member");
    expect(() => decodeListedRecording(encoded({ member: undefined }), "listed[0]")).toThrow("listed[0].member");
    expect(() => decodeListedRecording(encoded({ member: "2568" }), "listed[0]")).toThrow(
      'listed[0].member must be written key_type:key_value, got "2568"',
    );
    expect(() => decodeListedRecording(encoded({ member: "civicclerk_event_id:" }), "listed[0]")).toThrow(
      "listed[0].member must be written key_type:key_value",
    );
    expect(() => decodeListedRecording(encoded({ member: ":2568" }), "listed[0]")).toThrow(
      "listed[0].member must be written key_type:key_value",
    );
    expect(() => decodeListedRecording(encoded({ member: "Civicclerk:2568" }), "listed[0]")).toThrow(
      "listed[0].member must be written key_type:key_value",
    );
    expect(() => decodeListedRecording(encoded({ member: "x civicclerk_event_id:2568" }), "listed[0]")).toThrow(
      "listed[0].member must be written key_type:key_value",
    );
    expect(() => decodeListedRecording(encoded({ recording: null }), "listed[0]")).toThrow("listed[0].recording");
    expect(() => decodeListedRecording(encoded({ recording: "" }), "listed[0]")).toThrow(
      "listed[0].recording must be a non-empty string: a listing shows no empty recording",
    );
  });
});

describe("the listed recording's JSON form, over seeded pairs", () => {
  it("decodes what it encodes back to the same pair, through JSON text, for 200 pairs", () => {
    const next = seeded(2_568_367);
    const types = ["civicclerk_event_id", "granicus_clip_id", "laserfiche_meeting_folder", "wordpress_year_page_meeting"];
    const values = ["2568", "367", "a:b", "council/2024-01-09", " ", "ü", "\nline"];
    const recordings = [CLIP_367, "https://www.youtube.com/watch?v=abc", "x", "https://a.example/\"quoted\""];
    for (let run = 0; run < 200; run += 1) {
      const pair: ListedRecording = {
        member: `${types[next(types.length)] ?? "granicus_clip_id"}:${values[next(values.length)] ?? "1"}`,
        recording: recordings[next(recordings.length)] ?? CLIP_367,
      };
      const parsed: unknown = JSON.parse(JSON.stringify(encodeListedRecording(pair)));
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not a record");
      expect(decodeListedRecording(Object.fromEntries(Object.entries(parsed)), "listed")).toEqual(pair);
    }
  });
});
