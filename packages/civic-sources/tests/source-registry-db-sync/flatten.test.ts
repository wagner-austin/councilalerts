import {
  describe,
  expect,
  it,
} from "vitest";
import { type RegisteredBody } from "../../src/source-registry/types/body.js";
import {
  canonicalizeJson,
  flattenRegistryByWatcherName,
} from "../../src/source-registry/db-sync.js";
import {
  makeDocumentSource,
  makeMeetingSource,
} from "./_harness.js";

describe("canonicalizeJson", () => {
  it("stringifies primitives", () => {
    expect(canonicalizeJson("hello")).toBe('"hello"');
    expect(canonicalizeJson(42)).toBe("42");
    expect(canonicalizeJson(true)).toBe("true");
  });

  it("stringifies null + undefined via standard JSON.stringify", () => {
    expect(canonicalizeJson(null)).toBe("null");
    expect(canonicalizeJson(undefined)).toBe(JSON.stringify(undefined));
  });

  it("recursively walks arrays", () => {
    expect(canonicalizeJson([3, 1, 2])).toBe("[3,1,2]");
  });

  it("sorts object keys lexicographically (order-insensitive)", () => {
    expect(canonicalizeJson({ b: 1, a: 2 })).toBe(canonicalizeJson({ a: 2, b: 1 }));
    expect(canonicalizeJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  it("handles nested object-in-array-in-object", () => {
    const value = { z: [{ b: 1, a: 2 }, 3] };
    expect(canonicalizeJson(value)).toBe('{"z":[{"a":2,"b":1},3]}');
  });
});

describe("flattenRegistryByWatcherName", () => {
  it("returns an empty map for an empty registry", () => {
    expect(flattenRegistryByWatcherName([]).size).toBe(0);
  });

  it("handles a body with no meetingSources (the ?? [] nullish branch)", () => {

    const body: RegisteredBody = {
      jurisdiction: "x",
      body: "y",
      notes: "",
      ingestionTier: "full",
      categories: [],
      documentSources: [makeDocumentSource({ watcherName: "only-doc" })],
    };
    const flat = flattenRegistryByWatcherName([body]);
    expect(flat.size).toBe(1);
    expect(flat.has("only-doc")).toBe(true);
  });

  it("flattens meetingSources + documentSources by watcherName", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [makeMeetingSource({ watcherName: "m-1" })],
      documentSources: [makeDocumentSource({ watcherName: "d-1" })],
    };
    const flat = flattenRegistryByWatcherName([body]);
    expect(flat.size).toBe(2);
    expect(flat.get("m-1")?.watcherName).toBe("m-1");
    expect(flat.get("d-1")?.watcherName).toBe("d-1");
  });

  it("throws on duplicate watcherName across meetingSources entries", () => {
    const shared = makeMeetingSource({ watcherName: "shared" });
    expect(() =>
      flattenRegistryByWatcherName([
        {
          jurisdiction: "a", body: "x", notes: "", ingestionTier: "full", categories: [],
          meetingSources: [shared, shared],
        },
      ]),
    ).toThrow(/duplicate watcherName in registry: shared/);
  });

  it("throws on duplicate watcherName across meetingSource + documentSource pair", () => {
    expect(() =>
      flattenRegistryByWatcherName([
        {
          jurisdiction: "a", body: "x", notes: "", ingestionTier: "full", categories: [],
          meetingSources: [makeMeetingSource({ watcherName: "shared" })],
          documentSources: [makeDocumentSource({ watcherName: "shared" })],
        },
      ]),
    ).toThrow(/duplicate watcherName in registry: shared/);
  });
});
