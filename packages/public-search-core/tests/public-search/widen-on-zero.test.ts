import {
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PUBLIC_PORTAL_CATEGORY_SLUGS } from "@councilalerts/public-portal";
import { PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS } from "@councilalerts/shared";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
import {
  handlePublicSearch,
} from "../../src/public-search.js";
import {
  buildFakeHooks,
  makeSearchHit,
  productionDeadline,
  searchParams,
  zeroWhenFaceted,
} from "./_harness.js";

describe("handlePublicSearch — widen-on-zero", () => {

  it("re-runs as a literal keyword search when an inferred facet finds nothing", async () => {
    const { hooks, calls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "video",
    }));

    expect(calls).toHaveLength(2);

    expect(calls[0]?.categoryPattern).toBe("%.video");
    expect(calls[0]?.tsquery).toBe("");

    expect(calls[1]?.categoryPattern).toBe(undefined);
    expect(calls[1]?.tsquery).toBe("'video'");
    expect(outcome.response.totalMatches).toBe(7);
    expect(outcome.response.relaxedFacets).toStrictEqual(["video"]);
  });

  it("needs no widening for a doc-type the parser already declines to facet", async () => {

    const { hooks, calls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "memo",
    }));

    expect(calls).toHaveLength(1);
    expect(calls[0]?.categoryPattern).toBe(undefined);
    expect(calls[0]?.tsquery).toBe("'memo'");
    expect(outcome.response.relaxedFacets).toStrictEqual([]);
  });

  it("keeps the user's other words when it hands the facet word back", async () => {
    const { hooks, calls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "sober living staff report",
    }));

    expect(calls[0]?.tsquery).toBe("'sober' & 'living'");
    expect(calls[0]?.categoryPattern).toBe("%.staff-report");

    expect(calls[1]?.tsquery).toBe("'sober' & 'living' & 'staff' & 'report'");
    expect(calls[1]?.categoryPattern).toBe(undefined);
  });

  it("does not widen when the narrow search already found something", async () => {
    const { hooks, calls } = buildFakeHooks({ searchTotal: 3 });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "irvine agenda",
    }));

    expect(calls).toHaveLength(1);
    expect(outcome.response.relaxedFacets).toStrictEqual([]);
  });

  it("does not widen a zero that had no inferred facet to blame", async () => {

    const { hooks, calls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "nonexistent phrase",
    }));

    expect(calls).toHaveLength(1);
    expect(outcome.response.totalMatches).toBe(0);
    expect(outcome.response.relaxedFacets).toStrictEqual([]);
  });

  it("never relaxes a facet the user asked for by URL override", async () => {

    const { hooks, calls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "sober living",
      docTypeOverride: "staff-report",
    }));

    expect(calls).toHaveLength(1);
    expect(calls[0]?.categoryPattern).toBe("%.staff-report");
    expect(outcome.response.totalMatches).toBe(0);
    expect(outcome.response.relaxedFacets).toStrictEqual([]);
  });

  it("drops the inferred axis while keeping the overridden one", async () => {
    const { hooks, calls } = buildFakeHooks({
      searchResponder: (call) =>
        call.categoryPattern !== undefined
          ? { rows: [], total: 0, totalGroups: 0, matchingDocuments: 0, matchingJurisdictions: 0 }
          : { rows: [makeSearchHit()], total: 4, totalGroups: 4, matchingDocuments: 9, matchingJurisdictions: 2 },
    });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "irvine video",
      jurisdictionsOverride: ["gardengrove"],
    }));

    expect(calls[1]?.categoryPattern).toBe(undefined);
    expect(calls[1]?.jurisdictions).toStrictEqual(["gardengrove"]);
    expect(outcome.response.totalMatches).toBe(4);

    expect(outcome.response.matchingDocuments).toBe(9);
  });

  it("relaxes an inferred body while an overridden doc-type stays applied", async () => {

    const { hooks, calls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "city council zoning",
      docTypeOverride: "agenda",
    }));

    expect(calls).toHaveLength(2);
    expect(calls[0]?.bodyPattern).toBe("%.council.%");
    expect(calls[0]?.categoryPattern).toBe("%.agenda");
    expect(calls[1]?.bodyPattern).toBe(undefined);
    expect(calls[1]?.categoryPattern).toBe("%.agenda");
    expect(calls[1]?.tsquery).toBe("'zoning' & 'city' & 'council'");
  });

  it("preserves an explicitly typed date across the widening", async () => {

    const { hooks, calls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "06.23.26 irvine video",
    }));

    expect(calls[0]?.meetingDate).toBe("2026-06-23");
    expect(calls[1]?.meetingDate).toBe("2026-06-23");
    expect(calls[1]?.tsquery).toBe("'video'");
    expect(calls[1]?.jurisdictions).toStrictEqual(["irvine"]);
  });

  it("reports an honest zero when even the literal search finds nothing", async () => {
    const { hooks, calls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({
      query: "irvine video",
    }));

    expect(calls).toHaveLength(2);
    expect(outcome.response.totalMatches).toBe(0);
    expect(outcome.response.relaxedFacets).toStrictEqual(["video"]);
    expect(calls[1]?.jurisdictions).toStrictEqual(["irvine"]);
  });

  it("still ships the publication allowlist on the widened attempt", async () => {

    const { hooks, calls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "video" }));

    expect(calls[1]?.allowedCategories).toStrictEqual(
      PUBLIC_PORTAL_CATEGORY_SLUGS,
    );
  });

  it("gives the retry only what the first attempt left of the request's budget", async () => {
    vi.useFakeTimers();
    try {
      const sleepMs = 50;
      const timerSlackMs = 10;
      const { hooks, calls } = buildFakeHooks({
        searchResponder: zeroWhenFaceted,
        onSearch: () => {
          vi.advanceTimersByTime(sleepMs);
        },
      });

      await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "video" }));

      expect(calls).toHaveLength(2);
      const firstBudget = calls[0]?.statementTimeoutMs;
      const retryBudget = calls[1]?.statementTimeoutMs;
      if (firstBudget === undefined || retryBudget === undefined) {
        throw new Error("an attempt recorded no statement timeout");
      }
      expect(firstBudget).toBeLessThanOrEqual(PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS);
      expect(firstBudget).toBeGreaterThan(PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS - sleepMs);
      expect(retryBudget).toBeLessThanOrEqual(firstBudget - (sleepMs - timerSlackMs));
      expect(retryBudget).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("omits relaxed facet words from the search log when widening", async () => {
    const { hooks, logLines } = buildFakeHooks({
      searchResponder: zeroWhenFaceted,
    });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "video SENTINEL_WIDEN_TERM" }));

    const allLogs = JSON.stringify(logLines);
    expect(allLogs).not.toContain("video");
    expect(allLogs).not.toContain("SENTINEL_WIDEN_TERM");
    expect(allLogs).not.toContain("relaxed_facets");
    const line = logLines
      .map((l): unknown => JSON.parse(l))
      .filter(isRecord)
      .find((l) => l.event === "public_search");
    if (line === undefined) throw new Error("no public_search log line emitted");
    expect(line.result_count).toBe(7);
  });

  it("omits search words from the log on an ordinary search", async () => {
    const { hooks, logLines } = buildFakeHooks({ searchTotal: 2 });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "sober living" }));

    const allLogs = JSON.stringify(logLines);
    expect(allLogs).not.toContain("sober");
    expect(allLogs).not.toContain("living");
    expect(allLogs).not.toContain("relaxed_facets");
    const line = logLines
      .map((l): unknown => JSON.parse(l))
      .filter(isRecord)
      .find((l) => l.event === "public_search");
    if (line === undefined) throw new Error("no public_search log line emitted");
    expect(line.result_count).toBe(2);
  });
});
