import { describe, expect, it } from "vitest";
import { _execAndDecode3, parseSearchQuery } from "../src/index.js";
import { joinIsoDate, MONTH_NAMES } from "@councilalerts/shared";
import { PUBLIC_PORTAL_CATEGORY_SLUGS } from "@councilalerts/public-portal";

const REGISTERED_BODIES = [...new Map(PUBLIC_PORTAL_CATEGORY_SLUGS.map((s) => { const [jurisdiction, body] = s.split("."); return [`${jurisdiction}.${body}`, { jurisdiction, body }]; })).values()];
import type { Fixture } from "./_harness.js";

const BODY_PHRASE_FIXTURES: readonly Fixture[] = [
  {
    name: "'city council' alias -> %.council.%",
    input: "city council",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: undefined,
    bodyPattern: "%.council.%",
  },
  {
    name: "'city council agenda irvine' -> all four facets, empty FTS",
    input: "city council agenda irvine",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: "%.agenda",
    jurisdiction: "irvine",
    bodyPattern: "%.council.%",
  },
];

describe("parseSearchQuery — body phrase aliases", () => {
  for (const fx of BODY_PHRASE_FIXTURES) {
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

const JURISDICTION_PHRASE_FIXTURES: readonly Fixture[] = [
  {
    name: "'garden grove' alias -> gardengrove. prefix",
    input: "garden grove",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: "gardengrove",
    bodyPattern: undefined,
  },
  {
    name: "'costa mesa' (derived from its label) -> costa-mesa. prefix",
    input: "costa mesa",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: "costa-mesa",
    bodyPattern: undefined,
  },
  {
    name: "'city of orange' (three words, derived) -> city-of-orange. prefix",
    input: "city of orange",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: "city-of-orange",
    bodyPattern: undefined,
  },
  {
    name: "'huntington beach city council' -> huntington-beach. prefix + council body",
    input: "huntington beach city council",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdiction: "huntington-beach",
    bodyPattern: "%.council.%",
  },
  {
    name: "'rancho santa margarita minutes' (three-word city + docType)",
    input: "rancho santa margarita minutes",
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: "%.minutes",
    jurisdiction: "rancho-santa-margarita",
    bodyPattern: undefined,
  },
];

describe("parseSearchQuery — jurisdiction phrase aliases", () => {
  for (const fx of JURISDICTION_PHRASE_FIXTURES) {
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

describe("parseSearchQuery — every SOURCE_REGISTRY body is recognized", () => {
  for (const body of REGISTERED_BODIES) {
    const slugSpaced = body.body.replaceAll("-", " ");
    const expectedPattern = `%.${body.body}.%`;
    it(`"${slugSpaced}" -> bodyPattern=${expectedPattern} (jurisdiction ${body.jurisdiction})`, () => {
      const result = parseSearchQuery(slugSpaced);
      expect(result.bodyPattern).toBe(expectedPattern);
    });
  }

  it("the registry has at least one body (smoke test)", () => {
    expect(REGISTERED_BODIES.length).toBeGreaterThan(0);
  });
});

describe("_execAndDecode3 (internal helper)", () => {
  it("returns groups tuple + matched span when the regex has 3 capture groups", () => {
    const result = _execAndDecode3(/(\w+)-(\w+)-(\w+)/, "alpha-beta-gamma");
    if (result === undefined) throw new Error("expected match");
    expect(result.groups).toEqual(["alpha", "beta", "gamma"]);
    expect(result.matched).toBe("alpha-beta-gamma");
    expect(result.index).toBe(0);
  });

  it("returns undefined when the regex does not match", () => {
    const result = _execAndDecode3(/(\d+)-(\d+)-(\d+)/, "no-digits-here");
    expect(result).toBeUndefined();
  });

  it("returns undefined when the regex has fewer than 3 capture groups", () => {
    const result = _execAndDecode3(/(\w+)/, "alpha");
    expect(result).toBeUndefined();
  });
});

describe("a date with its month in words", () => {
  it.each(MONTH_NAMES.map((name, index) => [name, joinIsoDate(2026, index + 1, 23)]))(
    "reads %s, its short name and its capitals as %s",
    (name, day) => {
      const written = [name, name.slice(0, 3), name.toUpperCase()].map((month) => `${month} 23, 2026`);
      expect(written.map((query) => parseSearchQuery(query).meetingDate)).toEqual([day, day, day]);
    },
  );
});
