import { describe, expect, it } from "vitest";
import { parseSearchQuery } from "../src/index.js";
import type { Fixture } from "./_harness.js";

const BODY_FIXTURES: readonly Fixture[] = [
  {
    name: "single-word body 'council' -> %.council.% cross-jurisdiction",
    input: "council",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: undefined,
    bodyPattern: "%.council.%",
  },
  {
    name: "body + docType: 'council agenda' -> body + agenda facets",
    input: "council agenda",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: "%.agenda",
    jurisdiction: undefined,
    bodyPattern: "%.council.%",
  },
  {
    name: "body + docType: 'council minutes'",
    input: "council minutes",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: "%.minutes",
    jurisdiction: undefined,
    bodyPattern: "%.council.%",
  },
  {
    name: "all three: 'irvine council agenda'",
    input: "irvine council agenda",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: "%.agenda",
    jurisdiction: "irvine",
    bodyPattern: "%.council.%",
  },
  {
    name: "all four (with date): 'irvine city council agenda 6.23.26'",
    input: "irvine city council agenda 6.23.26",
    textForFts: "",
    meetingDate: "2026-06-23",
    categoryPattern: "%.agenda",
    jurisdiction: "irvine",
    bodyPattern: "%.council.%",
  },
  {
    name: "body + leftover text: 'city council zoning'",
    input: "city council zoning",
    textForFts: "zoning",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: undefined,
    bodyPattern: "%.council.%",
  },
  {
    name: "second body token passes through as FTS text",
    input: "council council",
    textForFts: "council",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: undefined,
    bodyPattern: "%.council.%",
  },
];

describe("parseSearchQuery — body facet (registry-derived)", () => {
  for (const fx of BODY_FIXTURES) {
    it(fx.name, () => {
      const result = parseSearchQuery(fx.input);
      expect(result.textForFts).toBe(fx.textForFts);
      expect(result.meetingDate).toBe(fx.meetingDate);
      expect(result.categoryPattern).toBe(fx.categoryPattern);
      expect(result.jurisdiction).toBe(fx.jurisdiction);
      expect(result.bodyPattern).toBe(fx.bodyPattern);
    });
  }
});

const STOPWORD_FIXTURES: readonly Fixture[] = [
  {
    name: "'recent irvine agenda' == 'irvine agenda' (recent stripped)",
    input: "recent irvine agenda",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: "%.agenda",
    jurisdiction: "irvine",
    bodyPattern: undefined,
  },
  {
    name: "'latest city council' == 'city council' (latest stripped)",
    input: "latest city council",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: undefined,
    bodyPattern: "%.council.%",
  },
  {
    name: "'newest anaheim minutes' == 'anaheim minutes'",
    input: "newest anaheim minutes",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: "%.minutes",
    jurisdiction: "anaheim",
    bodyPattern: undefined,
  },
  {
    name: "'last costa mesa' == 'costa mesa'",
    input: "last costa mesa",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: "costa-mesa",
    bodyPattern: undefined,
  },
  {
    name: "stopword + real FTS text: 'recent oak creek' -> 'oak creek'",
    input: "recent oak creek",
    textForFts: "oak creek",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: undefined,
    bodyPattern: undefined,
  },
];

describe("parseSearchQuery — sort-hint stopwords", () => {
  for (const fx of STOPWORD_FIXTURES) {
    it(fx.name, () => {
      const result = parseSearchQuery(fx.input);
      expect(result.textForFts).toBe(fx.textForFts);
      expect(result.meetingDate).toBe(fx.meetingDate);
      expect(result.categoryPattern).toBe(fx.categoryPattern);
      expect(result.jurisdiction).toBe(fx.jurisdiction);
      expect(result.bodyPattern).toBe(fx.bodyPattern);
      expect(result.sortByDate).toBe(true);
    });
  }

  it("a query of nothing but a sort hint asks for the newest documents, with no words left to search", () => {
    for (const word of ["latest", "newest", "recent", "last", "LATEST"]) {
      const result = parseSearchQuery(word);
      expect(result.textForFts).toBe("");
      expect(result.sortByDate).toBe(true);
      expect(result.facetedTokens).toEqual([]);
    }
  });

  it("a query with no sort hint keeps the default order", () => {
    expect(parseSearchQuery("oak creek").sortByDate).toBe(false);
    expect(parseSearchQuery("irvine agenda").sortByDate).toBe(false);
    expect(parseSearchQuery("").sortByDate).toBe(false);
    expect(parseSearchQuery("budget 2026-06-23").sortByDate).toBe(false);
  });

  it("'recent irvine agenda' produces identical facets to 'irvine agenda'", () => {
    const a = parseSearchQuery("recent irvine agenda");
    const b = parseSearchQuery("irvine agenda");
    expect(a.textForFts).toBe(b.textForFts);
    expect(a.meetingDate).toBe(b.meetingDate);
    expect(a.categoryPattern).toBe(b.categoryPattern);
    expect(a.jurisdiction).toBe(b.jurisdiction);
    expect(a.bodyPattern).toBe(b.bodyPattern);
  });

  it("keeps quoted phrases intact without stripping facet or sort-hint words inside quotes", () => {
    const phraseWithFacet = parseSearchQuery('irvine "city council" "brown act"');
    expect(phraseWithFacet.jurisdiction).toBe("irvine");
    expect(phraseWithFacet.bodyPattern).toBeUndefined();
    expect(phraseWithFacet.textForFts).toBe('"city council" "brown act"');

    const phraseWithSortWord = parseSearchQuery('"last meeting"');
    expect(phraseWithSortWord.textForFts).toBe('"last meeting"');
    expect(phraseWithSortWord.sortByDate).toBe(false);

    const unclosed = parseSearchQuery('irvine "affordable housing');
    expect(unclosed.jurisdiction).toBe("irvine");
    expect(unclosed.textForFts).toBe('"affordable housing');
  });
});
