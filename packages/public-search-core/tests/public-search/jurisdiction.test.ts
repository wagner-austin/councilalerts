import { describe, expect, it } from "vitest";
import { SOURCE_REGISTRY, scorecardJurisdictions } from "@councilalerts/civic-sources";
import { resolveCategoryLabels } from "@councilalerts/shared";
import { handlePublicSearch } from "../../src/public-search.js";
import { buildFakeHooks, productionDeadline, searchParams } from "./_harness.js";

describe("public search city scope", () => {
  it.each(scorecardJurisdictions(SOURCE_REGISTRY))("never widens %s into another city", async (city) => {
    const label = resolveCategoryLabels(`${city}.council.agenda`).jurisdictionLabel;
    const { hooks, calls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: `${label} city council agenda`,
    }));
    expect(calls).toHaveLength(2);
    expect(calls.map((call) => call.jurisdictions)).toStrictEqual([[city], [city]]);
    expect(outcome.response.groups).toStrictEqual([]);
    expect(outcome.response.relaxedFacets).not.toContain(label.toLowerCase());
  });

  it("does not retry a city-only query when no document matches", async () => {
    const { hooks, calls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "Irvine" }));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.jurisdictions).toStrictEqual(["irvine"]);
    expect(outcome.response.relaxedFacets).toStrictEqual([]);
    expect(outcome.response.coverageNotice).toBe(null);
  });

  it("explains an unpublished city instead of implying it has no records", async () => {
    const { hooks, calls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "agenda",
      jurisdictionsOverride: ["meadowbrook"],
    }));
    expect(calls.map((call) => call.jurisdictions)).toStrictEqual([["meadowbrook"], ["meadowbrook"]]);
    expect(outcome.response.coverageNotice).toBe(
      "Records for Meadowbrook are not published on this search portal. " +
      "This does not mean the city has no records. Results stay within your selected cities.",
    );
    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([0, 0]);
  });

  it("uses the effective selection for availability, including mixed published and unpublished cities", async () => {
    const { hooks, calls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "Irvine agenda", jurisdictionsOverride: ["irvine", "meadowbrook"],
    }));
    expect(calls.map((call) => call.jurisdictions)).toStrictEqual([
      ["irvine", "meadowbrook"], ["irvine", "meadowbrook"],
    ]);
    expect(outcome.response.coverageNotice).toContain("Records for Meadowbrook are not published");
    expect(outcome.response.coverageNotice).not.toContain("Records for Irvine");
  });

  it("an explicit published city overrides an unavailable name in prose", async () => {
    const { hooks, calls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "Meadowbrook agenda", jurisdictionsOverride: ["irvine"],
    }));
    expect(calls.map((call) => call.jurisdictions)).toStrictEqual([["irvine"], ["irvine"]]);
    expect(outcome.response.coverageNotice).toBe(null);
  });
});
