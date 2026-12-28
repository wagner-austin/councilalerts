import { describe, expect, it } from "vitest";

import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";

const MEETING_WATCHERS: readonly { readonly watcherName: string; readonly expected: string }[] =
  SOURCE_REGISTRY.flatMap((body) =>
    (body.meetingSources ?? []).map((source) => ({
      watcherName: source.watcherName,
      expected: `${body.jurisdiction}-${body.body}-${source.platform}`,
    })),
  );

describe("meeting watcher names", () => {
  it("examines every meeting source in the registry", () => {
    const expectedCount = SOURCE_REGISTRY.reduce(
      (sum, body) => sum + (body.meetingSources?.length ?? 0),
      0,
    );
    expect(MEETING_WATCHERS.length).toBeGreaterThan(0);
    expect(MEETING_WATCHERS.length).toBe(expectedCount);
    expect(MEETING_WATCHERS.map((watcher) => watcher.watcherName)).toEqual(
      expect.arrayContaining([
        "irvine-council-granicus",
        "fullerton-council-granicus",
        "huntington-beach-council-granicus",
        "san-clemente-council-granicus",
        "gardengrove-council-provox-icompass",
      ]),
    );
  });

  it("names each one <jurisdiction>-<body>-<platform>", () => {
    expect(MEETING_WATCHERS.filter((w) => w.watcherName !== w.expected)).toEqual([]);
  });

  it("gives no two meeting sources the same name", () => {
    const names = MEETING_WATCHERS.map((w) => w.watcherName);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });
});
