import { describe, expect, it } from "vitest";

import { walkMeetingPages, type MeetingPageReader } from "../../../src/parsers/meeting/recording-walk.js";
import { buildParserContext } from "../../_test-hooks.js";

interface Entry {
  readonly id: string;
  readonly date: string;
  readonly shows: string | null;
}

const BEFORE: Entry = { id: "before", date: "2019-12-31", shows: "https://youtu.be/before" };
const ON_FLOOR: Entry = { id: "floor", date: "2020-01-01", shows: "https://youtu.be/floor" };
const HELD: Entry = { id: "held", date: "2023-05-09", shows: "https://youtu.be/held" };
const MOVED: Entry = { id: "moved", date: "2024-06-11", shows: "https://youtu.be/new" };
const EMPTY: Entry = { id: "empty", date: "2025-02-04", shows: "" };
const NONE: Entry = { id: "none", date: "2025-03-04", shows: null };
const ENTRIES: readonly Entry[] = [BEFORE, ON_FLOOR, HELD, MOVED, EMPTY, NONE];

function reader(read: string[]): MeetingPageReader<Entry, Entry> {
  return {
    dateOf: (e) => e.date,
    memberOf: (e) => `revize_record_id:${e.id}`,
    readPage: async (e): Promise<Entry> => {
      read.push(e.id);
      return e;
    },
    recordingOf: (page) => page.shows,
  };
}

describe("walkMeetingPages", () => {
  it("reads nothing, counts nothing and re-reads nothing on a run that is not counting", async () => {
    const read: string[] = [];
    let heldAsked = false;
    const ctx = buildParserContext({
      getHeldRecordingUrls: async () => {
        heldAsked = true;
        return new Map();
      },
    });
    const walk = await walkMeetingPages(ctx, "stanton", "council", ENTRIES, reader(read));
    expect([walk.recordingOf, walk.rereads(MOVED), walk.pageOf(MOVED), read, heldAsked]).toEqual([
      null,
      false,
      undefined,
      [],
      false,
    ]);
  });

  it("reads each page from the floor on once, and names no recording for a meeting before it or one showing none", async () => {
    const read: string[] = [];
    const ctx = buildParserContext({ recordingCountDue: async () => true });
    const walk = await walkMeetingPages(ctx, "stanton", "council", ENTRIES, reader(read));
    expect(read).toEqual(["floor", "held", "moved", "empty", "none"]);
    if (walk.recordingOf === null) throw new Error("expected a counting walk");

    expect(ENTRIES.map(walk.recordingOf)).toEqual([
      null,
      { member: "revize_record_id:floor", recording: "https://youtu.be/floor" },
      { member: "revize_record_id:held", recording: "https://youtu.be/held" },
      { member: "revize_record_id:moved", recording: "https://youtu.be/new" },
      null,
      null,
    ]);
    expect([walk.pageOf(BEFORE), walk.pageOf(HELD)]).toEqual([undefined, HELD]);
  });

  it("re-reads a meeting whose page shows a recording it does not hold, and none other", async () => {
    let askedFor: readonly string[] = [];
    const ctx = buildParserContext({
      recordingCountDue: async () => true,
      getHeldRecordingUrls: async (jurisdiction, bodySlug) => {
        askedFor = [jurisdiction, bodySlug];
        return new Map([
          ["revize_record_id:held", "https://youtu.be/held"],
          ["revize_record_id:moved", "https://youtu.be/old"],
          ["revize_record_id:none", "https://youtu.be/none"],
        ]);
      },
    });
    const walk = await walkMeetingPages(ctx, "stanton", "council", ENTRIES, reader([]));
    expect(askedFor).toEqual(["stanton", "council"]);

    expect(ENTRIES.filter(walk.rereads).map((e) => e.id)).toEqual(["floor", "moved"]);
  });

  it("propagates a page that fails to read, so no count is reported", async () => {
    const ctx = buildParserContext({ recordingCountDue: async () => true });
    const failing: MeetingPageReader<Entry, Entry> = {
      ...reader([]),
      readPage: async (e) => {
        if (e.id === "moved") throw new Error("Revize fetch failed: HTTP 503");
        return e;
      },
    };
    await expect(walkMeetingPages(ctx, "stanton", "council", ENTRIES, failing)).rejects.toThrow("Revize fetch failed: HTTP 503");
  });

  it("hands recordingOf the entry and the full map of walked pages", async () => {
    const seenCounts: number[] = [];
    const ctx = buildParserContext({ recordingCountDue: async () => true });
    const withPages: MeetingPageReader<Entry, Entry> = {
      ...reader([]),
      recordingOf: (page, entry, pages) => {
        expect(pages.get(entry)).toBe(page);
        seenCounts.push(pages.size);
        return page.shows;
      },
    };
    const walk = await walkMeetingPages(ctx, "stanton", "council", ENTRIES, withPages);
    expect(walk.recordingOf?.(HELD)).toEqual({ member: "revize_record_id:held", recording: "https://youtu.be/held" });
    expect(seenCounts).toEqual([5]);
  });
});
