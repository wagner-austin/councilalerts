import { describe, expect, it } from "vitest";

import { selectPlatformEntries } from "../../../src/parsers/meeting/platform-selection.js";

interface Entry {
  readonly date: string;
  readonly members: readonly string[];
  readonly changed: boolean;
}

describe("structural platform admission", () => {
  it("keeps namespaces distinct, settles by either key and permits a source-driven reread", () => {
    const entries: readonly Entry[] = [
      { date: "2026-01-01", members: ["clip:5"], changed: false },
      { date: "2026-01-01", members: ["event:6", "clip:7"], changed: false },
      { date: "2026-01-01", members: ["event:8"], changed: true },
      { date: "2019-12-31", members: ["event:9"], changed: true },
      { date: "", members: ["event:10"], changed: false },
      { date: "2020-01-01", members: ["event:11"], changed: false },
    ];
    expect(selectPlatformEntries(entries, {
      floor: "2020-01-01",
      known: new Set(["event:5", "clip:7", "event:8", "event:9"]),
      dateOf: (entry) => entry.date,
      membersOf: (entry) => entry.members,
      reread: (entry) => entry.changed,
    }).map((entry) => entry.members)).toEqual([
      ["clip:5"], ["event:8"], ["event:10"], ["event:11"],
    ]);
  });

  it("retains dated entries without a floor and settles unchanged entries", () => {
    expect(selectPlatformEntries(["event:1", "event:2"], {
      floor: null,
      known: new Set(["event:1"]),
      dateOf: () => "1900-01-01",
      membersOf: (entry) => [entry],
      reread: () => false,
    })).toEqual(["event:2"]);
  });
});
