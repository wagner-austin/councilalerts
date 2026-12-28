import {
  describe,
  expect,
  it,
} from "vitest";
import { parseSearchQuery } from "../src/index.js";
import { FIXTURES } from "./_harness.js";

describe("parseSearchQuery", () => {
  for (const fx of FIXTURES) {
    it(fx.name, () => {
      const result = parseSearchQuery(fx.input);
      expect(result.textForFts).toBe(fx.textForFts);
      expect(result.meetingDate).toBe(fx.meetingDate);
      expect(result.categoryPattern).toBe(fx.categoryPattern);
      expect(result.jurisdiction).toBe(fx.jurisdiction);
      expect(result.bodyPattern).toBe(fx.bodyPattern);
    });
  }

  it("returns a frozen object so consumers cannot mutate the result", () => {
    const result = parseSearchQuery("agenda irvine");
    expect(Object.isFrozen(result)).toBe(true);
  });
});

describe("parseSearchQuery — facetedTokens (the audit trail of what was consumed)", () => {

  it("is empty when nothing was lifted out of the text", () => {
    expect(parseSearchQuery("sober living").facetedTokens).toEqual([]);
    expect(parseSearchQuery("").facetedTokens).toEqual([]);
  });

  it("records a single-token doc-type facet", () => {
    expect(parseSearchQuery("irvine ordinance").facetedTokens).toEqual([
      "irvine",
      "ordinance",
    ]);
  });

  it("records the two-word doc-type alias as typed, not as the slug", () => {

    expect(parseSearchQuery("staff report").facetedTokens).toEqual([
      "staff report",
    ]);
  });

  it("records body and jurisdiction phrases in their matched surface form", () => {
    expect(parseSearchQuery("city council zoning").facetedTokens).toEqual([
      "city council",
    ]);
    expect(parseSearchQuery("costa mesa rates").facetedTokens).toEqual([
      "costa mesa",
    ]);
  });

  it("records every axis when one query hits all three", () => {
    const parsed = parseSearchQuery("irvine council agenda parking");
    expect(parsed.facetedTokens).toEqual(["council", "irvine", "agenda"]);
    expect(parsed.textForFts).toBe("parking");
  });

  it("omits the date axis — a date is not a word that can be searched", () => {
    const parsed = parseSearchQuery("06.23.26 irvine agenda");
    expect(parsed.meetingDate).toBe("2026-06-23");
    expect(parsed.facetedTokens).toEqual(["irvine", "agenda"]);
  });

  it("is frozen alongside the parse result", () => {
    expect(Object.isFrozen(parseSearchQuery("irvine agenda").facetedTokens)).toBe(
      true,
    );
  });
});

describe("parseSearchQuery — no typed word is silently discarded", () => {

  const splitWords = (s: string): readonly string[] =>
    s.split(/\s+/).filter((w) => w.length > 0);

  for (const fx of FIXTURES) {
    it(`invents no word: ${fx.name}`, () => {

      const lowered = splitWords(fx.input.toLowerCase());
      const reported = [
        ...splitWords(fx.textForFts),
        ...parseSearchQuery(fx.input).facetedTokens.flatMap(splitWords),
      ];
      expect(reported.filter((w) => !lowered.includes(w))).toEqual([]);
    });
  }

  for (const fx of FIXTURES.filter((f) => f.meetingDate === undefined)) {
    it(`loses no word: ${fx.name}`, () => {

      const parsed = parseSearchQuery(fx.input);
      const accounted = new Set([
        ...splitWords(parsed.textForFts),
        ...parsed.facetedTokens.flatMap(splitWords),
      ]);
      const lost = splitWords(fx.input.toLowerCase()).filter(
        (w) => !accounted.has(w) && !SORT_HINTS.has(w),
      );
      expect(lost).toEqual([]);
    });
  }
});

const SORT_HINTS: ReadonlySet<string> = new Set([
  "recent",
  "latest",
  "newest",
  "last",
]);
