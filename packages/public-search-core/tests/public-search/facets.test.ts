import { describe, expect, it } from "vitest";
import { PublicSearchSort } from "../../src/archive-types.js";
import {
  canRelax,
  hasAnyFacet,
  jurisdictionCoverageNotice,
  relaxFacets,
  resolveFacets,
} from "../../src/index.js";
import type { PublicSearchParams, ResolvedFacets } from "../../src/index.js";

function makeParams(overrides?: Partial<PublicSearchParams>): PublicSearchParams {
  return {
    query: "",
    offset: 0,
    limit: 20,
    meetingDateOverride: undefined,
    docTypeOverride: undefined,
    jurisdictionsOverride: undefined,
    bodyOverride: undefined,
    sortOverride: undefined,
    ...overrides,
  };
}

describe("resolveFacets", () => {
  it("extracts inferred jurisdiction, body, docType, date, and sort hint from query prose", () => {
    const facets = resolveFacets(
      makeParams({ query: "latest irvine council minutes 2026-06-09 budget" }),
    );
    expect(facets.textForFts).toBe("budget");
    expect(facets.meetingDate).toBe("2026-06-09");
    expect(facets.categoryPattern).toBe("%.minutes");
    expect(facets.jurisdictions).toStrictEqual(["irvine"]);
    expect(facets.bodyPattern).toBe("%.council.%");

    expect(facets.facetedTokens).not.toContain("irvine");
    expect(facets.facetedTokens.length).toBeGreaterThan(0);
    expect(facets.inferredAxes).toStrictEqual({ category: true, body: true });
    expect(facets.sort).toBe(PublicSearchSort.Date);
    expect(facets.sortHinted).toBe(true);
  });

  it("lets explicit URL overrides win per axis and marks them non-inferred", () => {
    const facets = resolveFacets(
      makeParams({
        query: "irvine council minutes 2026-06-09 budget",
        meetingDateOverride: "2026-07-01",
        docTypeOverride: "agenda",
        jurisdictionsOverride: ["anaheim", "fullerton"],
        bodyOverride: "planning-commission",
        sortOverride: PublicSearchSort.Relevance,
      }),
    );
    expect(facets.meetingDate).toBe("2026-07-01");
    expect(facets.categoryPattern).toBe("%.agenda");
    expect(facets.jurisdictions).toStrictEqual(["anaheim", "fullerton"]);
    expect(facets.bodyPattern).toBe("%.planning-commission.%");
    expect(facets.inferredAxes).toStrictEqual({ category: false, body: false });
    expect(facets.sort).toBe(PublicSearchSort.Relevance);
    expect(facets.sortHinted).toBe(false);
  });

  it("treats empty-string overrides as absent", () => {
    const facets = resolveFacets(
      makeParams({
        query: "budget",
        meetingDateOverride: "",
        docTypeOverride: "",
        bodyOverride: "",
      }),
    );
    expect(facets.meetingDate).toBeUndefined();
    expect(facets.categoryPattern).toBeUndefined();
    expect(facets.jurisdictions).toBeUndefined();
    expect(facets.bodyPattern).toBeUndefined();
    expect(facets.inferredAxes).toStrictEqual({ category: false, body: false });
    expect(facets.sort).toBe(PublicSearchSort.Date);
  });
});

describe("canRelax and relaxFacets", () => {
  it("reports whether any body or category axis was inferred", () => {
    const neither = resolveFacets(makeParams({ query: "budget" }));
    const categoryOnly = resolveFacets(makeParams({ query: "budget minutes" }));
    const bodyOnly = resolveFacets(makeParams({ query: "budget council" }));
    const explicitOnly = resolveFacets(
      makeParams({ query: "budget", docTypeOverride: "minutes", bodyOverride: "council" }),
    );
    expect(canRelax(neither)).toBe(false);
    expect(canRelax(categoryOnly)).toBe(true);
    expect(canRelax(bodyOnly)).toBe(true);
    expect(canRelax(explicitOnly)).toBe(false);
  });

  it("drops only inferred axes while preserving city scope, date, and explicit overrides", () => {
    const inferredBoth = resolveFacets(
      makeParams({ query: "irvine council minutes 2026-06-09 housing" }),
    );
    const relaxedBoth = relaxFacets(inferredBoth);
    expect(relaxedBoth.categoryPattern).toBeUndefined();
    expect(relaxedBoth.bodyPattern).toBeUndefined();
    expect(relaxedBoth.jurisdictions).toStrictEqual(["irvine"]);
    expect(relaxedBoth.meetingDate).toBe("2026-06-09");
    expect(relaxedBoth.textForFts).toContain("housing");
    expect(relaxedBoth.facetedTokens).toStrictEqual([]);
    expect(relaxedBoth.inferredAxes).toStrictEqual({ category: false, body: false });

    const mixedOverride = resolveFacets(
      makeParams({
        query: "council minutes",
        docTypeOverride: "agenda",
        bodyOverride: "finance-commission",
      }),
    );
    const relaxedMixed = relaxFacets(mixedOverride);
    expect(relaxedMixed.categoryPattern).toBe("%.agenda");
    expect(relaxedMixed.bodyPattern).toBe("%.finance-commission.%");
  });
});

describe("jurisdictionCoverageNotice", () => {
  it("returns null for unrestricted or fully published scopes", () => {
    const unrestricted = resolveFacets(makeParams({ query: "budget" }));
    const published = resolveFacets(makeParams({ query: "budget", jurisdictionsOverride: ["irvine"] }));
    expect(jurisdictionCoverageNotice(unrestricted)).toBeNull();
    expect(jurisdictionCoverageNotice(published)).toBeNull();
  });

  it("names unpublished requested agencies in the notice", () => {
    const unpublished = resolveFacets(
      makeParams({ query: "budget", jurisdictionsOverride: ["irvine", "san-diego"] }),
    );
    const notice = jurisdictionCoverageNotice(unpublished);
    expect(notice).toBe(
      "Records for San Diego are not published on this search portal. " +
        "This does not mean the city has no records. Results stay within your selected cities.",
    );
  });
});

describe("hasAnyFacet", () => {
  const empty: ResolvedFacets = {
    textForFts: "",
    meetingDate: undefined,
    categoryPattern: undefined,
    jurisdictions: undefined,
    bodyPattern: undefined,
    facetedTokens: [],
    inferredAxes: { category: false, body: false },
    sort: PublicSearchSort.Relevance,
    sortHinted: false,
  };

  it("returns false when all four axes are undefined and true when any axis is set", () => {
    expect(hasAnyFacet(empty)).toBe(false);
    expect(hasAnyFacet({ ...empty, meetingDate: "2026-06-09" })).toBe(true);
    expect(hasAnyFacet({ ...empty, categoryPattern: "%.minutes" })).toBe(true);
    expect(hasAnyFacet({ ...empty, jurisdictions: ["irvine"] })).toBe(true);
    expect(hasAnyFacet({ ...empty, bodyPattern: "%.council.%" })).toBe(true);
  });
});
