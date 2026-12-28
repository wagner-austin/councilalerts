import { describe, expect, it } from "vitest";
import { PlatformKeyType } from "@councilalerts/shared";

import { UnfiledReason, decodeUnfiledListing, encodeUnfiledListing, type UnfiledListing } from "../../src/index.js";

import { seeded } from "../_city-scorecard-facts.js";

const SILENT_POSTING: UnfiledListing = {
  date: "2022-09-20",
  name: "City Council Meeting",
  recording: "https://fullerton.granicus.com/player/clip/1537?view_id=2",
  keys: [{ keyType: PlatformKeyType.GranicusClipId, keyValue: "1537" }],
  unrecordedMeetings: [],
  reason: UnfiledReason.NoEventRecordsIt,
};

const REASONS: readonly UnfiledReason[] = [
  UnfiledReason.NoEventRecordsIt,
  UnfiledReason.SeveralEventsNameIt,
  UnfiledReason.TestMeeting,
  UnfiledReason.PostedBeforeItsDay,
  UnfiledReason.EmptyStart,
  UnfiledReason.LegistarTraining,
];

describe("encodeUnfiledListing", () => {
  it("writes Fullerton's silent posting in snake_case with each key as mtg_platform_keys names it, and the rule that unfiled it", () => {
    expect(encodeUnfiledListing(SILENT_POSTING)).toEqual({
      date: "2022-09-20",
      name: "City Council Meeting",
      recording: "https://fullerton.granicus.com/player/clip/1537?view_id=2",
      keys: [{ key_type: "granicus_clip_id", key_value: "1537" }],
      unrecorded_meetings: [],
      reason: "no_event_records_it",
    });
  });

  it("writes each rule under its own name", () => {
    expect(REASONS.map((reason) => encodeUnfiledListing({ ...SILENT_POSTING, reason }).reason)).toEqual([
      "no_event_records_it",
      "several_events_name_it",
      "test_meeting",
      "posted_before_its_day",
      "empty_start",
      "legistar_training",
    ]);
  });
});

describe("decodeUnfiledListing", () => {
  const encoded = (overrides: Record<string, unknown>): Record<string, unknown> => ({
    date: "2024-01-09",
    name: "City Council",
    recording: null,
    keys: [{ key_type: "granicus_clip_id", key_value: "1" }],
    unrecorded_meetings: [{ key_type: "legistar_event_id", key_value: "9" }],
    reason: "legistar_training",
    ...overrides,
  });

  it("reads a clip with no recording beside the Legistar meeting of its date that holds none", () => {
    expect(decodeUnfiledListing(encoded({}), "listing")).toEqual({
      date: "2024-01-09",
      name: "City Council",
      recording: null,
      keys: [{ keyType: PlatformKeyType.GranicusClipId, keyValue: "1" }],
      unrecordedMeetings: [{ keyType: PlatformKeyType.LegistarEventId, keyValue: "9" }],
      reason: UnfiledReason.LegistarTraining,
    });
  });

  it("refuses a date not written YYYY-MM-DD, a name that is no string, a key of no platform and a missing list, naming the field", () => {
    expect(() => decodeUnfiledListing(encoded({ date: "2024-1-9" }), "listing")).toThrow("listing.date");
    expect(() => decodeUnfiledListing(encoded({ name: 7 }), "listing")).toThrow("listing.name");
    expect(() => decodeUnfiledListing(encoded({ recording: 7 }), "listing")).toThrow("listing.recording");
    expect(() =>
      decodeUnfiledListing(encoded({ keys: [{ key_type: "granicus", key_value: "1" }] }), "listing"),
    ).toThrow("listing.keys[0].key_type");
    expect(() => decodeUnfiledListing(encoded({ unrecorded_meetings: undefined }), "listing")).toThrow(
      "listing.unrecorded_meetings must be an array, got undefined",
    );
    expect(() => decodeUnfiledListing(encoded({ keys: "1" }), "listing")).toThrow(
      "listing.keys must be an array, got string",
    );
    expect(() => decodeUnfiledListing(encoded({ reason: "rehearsal" }), "listing")).toThrow("listing.reason");
    expect(() => decodeUnfiledListing(encoded({ reason: undefined }), "listing")).toThrow("listing.reason");
  });
});

describe("the unfiled listing's JSON form, over seeded listings", () => {
  it("decodes what it encodes back to the same listing, through JSON text", () => {
    const raw = seeded(1_537_2004);
    const next = (bound: number): number => Math.floor((raw(1_000_003) * bound) / 1_000_003);
    const types = [PlatformKeyType.GranicusClipId, PlatformKeyType.GranicusEventId, PlatformKeyType.LegistarEventId];
    const key = (): { readonly keyType: PlatformKeyType; readonly keyValue: string } => ({
      keyType: types[next(types.length)] ?? PlatformKeyType.GranicusClipId,
      keyValue: String(1 + next(5000)),
    });
    for (let run = 0; run < 200; run += 1) {
      const listing: UnfiledListing = {
        date: `20${String(20 + next(7))}-${String(1 + next(12)).padStart(2, "0")}-${String(1 + next(28)).padStart(2, "0")}`,
        name: ["City Council", "CC Rehearsal", "", "Closed Session & Regular"][next(4)] ?? "",
        recording: next(2) === 0 ? null : `https://fullerton.granicus.com/player/clip/${String(next(9000))}?view_id=2`,
        keys: Array.from({ length: next(3) }, key),
        unrecordedMeetings: Array.from({ length: next(3) }, key),
        reason: REASONS[next(REASONS.length)] ?? UnfiledReason.NoEventRecordsIt,
      };
      const text = JSON.stringify(encodeUnfiledListing(listing));
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not a record");
      expect(decodeUnfiledListing(Object.fromEntries(Object.entries(parsed)), "listing")).toEqual(listing);
    }
  });
});
