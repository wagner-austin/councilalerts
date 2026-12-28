import {
  describe,
  expect,
  it,
} from "vitest";
import { PUBLIC_PORTAL_CATEGORY_SLUGS } from "@councilalerts/public-portal";
import { isRecord } from "@councilalerts/shared";
import {
  handlePublicSearch,
} from "../../src/public-search.js";
import type {
  PublicSearchParams,
} from "../../src/public-search-types.js";
import {
  NOT_SET,
  buildFakeHooks,
  makeSearchHit,
  productionDeadline,
  searchParams,
  shownMatches,
  zeroWhenFaceted,
} from "./_harness.js";

describe("handlePublicSearch", () => {

  it("searches with semantic embedding against california tenant", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "budget",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    const outcome = await handlePublicSearch(hooks, productionDeadline(), params);

    expect(outcome.response.groups.map((group) => [group.meeting, group.matchCount, group.moreMatches]))
      .toStrictEqual([[null, 1, 0]]);
    expect(shownMatches(outcome.response).map((hit) => hit.title)).toStrictEqual(["City Budget"]);
    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([1, 1]);
    expect(outcome.response.offset).toBe(0);
    expect(outcome.response.limit).toBe(20);

    expect(Object.keys(outcome).sort()).toEqual(
      ["embedMs", "latencyMs", "response", "sqlMs"],
    );
    if (typeof outcome.latencyMs !== "number") throw new Error("latencyMs not number");
    if (typeof outcome.embedMs !== "number") throw new Error("embedMs not number");
    if (typeof outcome.sqlMs !== "number") throw new Error("sqlMs not number");
    expect(outcome.embedMs + outcome.sqlMs).toBeLessThanOrEqual(outcome.latencyMs + 2);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    expect(searchCall?.embedding).toBe("[0.1,0.2,0.3]");
  });

  it("ships the publication allowlist on every search", async () => {

    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "budget",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    expect(searchCall?.allowedCategories).toEqual(PUBLIC_PORTAL_CATEGORY_SLUGS);

    expect(searchCall?.floorDate).toBe("2020-01-01");
  });

  it("ships the floor even when the reader asks for a date before it", async () => {

    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "budget",
      offset: 0,
      limit: 20,
      meetingDateOverride: "2016-06-14",
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    expect(searchCall?.meetingDate).toBe("2016-06-14");
    expect(searchCall?.floorDate).toBe("2020-01-01");
  });

  it("cannot be widened past the allowlist by a caller-supplied facet", async () => {

    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "psilocybin",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: ["research"],
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    expect(searchCall?.jurisdictions).toStrictEqual(["research"]);
    expect(searchCall?.allowedCategories).toEqual(PUBLIC_PORTAL_CATEGORY_SLUGS);
    expect(
      (searchCall?.allowedCategories ?? []).filter((slug) =>
        slug.startsWith("research."),
      ),
    ).toEqual([]);
  });

  it("falls back to keyword-only when embedding returns undefined", async () => {
    const { hooks, calls } = buildFakeHooks({ embeddingResult: NOT_SET });
    const params: PublicSearchParams = {
      query: "test",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    expect(searchCall?.embedding).toBeUndefined();
  });

  it("returns empty results when no matches", async () => {
    const { hooks } = buildFakeHooks({ searchResults: [], searchTotal: 0 });
    const params: PublicSearchParams = {
      query: "nonexistent",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    const outcome = await handlePublicSearch(hooks, productionDeadline(), params);

    expect(outcome.response.groups).toStrictEqual([]);
    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([0, 0]);
  });

  it("passes pagination through", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "test",
      offset: 40,
      limit: 10,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    expect(searchCall?.offset).toBe(40);
    expect(searchCall?.limit).toBe(10);
  });

  it("short-circuits with empty results when the query reduces to no tsquery terms (all stopwords)", async () => {
    const { hooks, logLines } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "    ",
      offset: 0,
      limit: 10,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    const outcome = await handlePublicSearch(hooks, productionDeadline(), params);

    expect(outcome.response.groups).toStrictEqual([]);
    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([0, 0]);
    expect(outcome.embedMs).toBe(0);
    expect(outcome.sqlMs).toBe(0);

    expect(logLines).toHaveLength(1);
    const rawLine = logLines[0] ?? "{}";
    const parsed: unknown = JSON.parse(rawLine);
    if (!isRecord(parsed)) throw new Error("expected object");
    expect(parsed["event"]).toBe("public_search");
    expect(parsed["result_count"]).toBe(0);
    expect(parsed["embed_ms"]).toBe(0);
    expect(parsed["sql_ms"]).toBe(0);
  });

  it("emits the slow_public_search log line when latency exceeds the 500ms threshold", async () => {

    const { hooks, logLines } = buildFakeHooks({ searchSleepMs: 600 });
    const params: PublicSearchParams = {
      query: "slow-test",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    const outcome = await handlePublicSearch(hooks, productionDeadline(), params);

    expect(outcome.sqlMs).toBeGreaterThanOrEqual(500);
    expect(outcome.latencyMs).toBeGreaterThan(500);
    expect(logLines).toHaveLength(2);
    const events: string[] = [];
    for (const line of logLines) {
      const parsed: unknown = JSON.parse(line);
      if (!isRecord(parsed)) throw new Error("expected object");
      const evt = parsed["event"];
      if (typeof evt !== "string") throw new Error("event must be string");
      events.push(evt);
    }
    expect(events.sort()).toEqual(["public_search", "slow_public_search"]);
  });

  it("emits embed_ms + sql_ms on the structured log line for the real-query happy path", async () => {
    const { hooks, logLines } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "budget",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    expect(logLines).toHaveLength(1);
    const parsed: unknown = JSON.parse(logLines[0] ?? "{}");
    if (!isRecord(parsed)) throw new Error("expected object");
    expect(parsed["event"]).toBe("public_search");

    if (typeof parsed["embed_ms"] !== "number") {
      throw new Error("embed_ms missing or non-numeric");
    }
    if (typeof parsed["sql_ms"] !== "number") {
      throw new Error("sql_ms missing or non-numeric");
    }
    if (typeof parsed["latency_ms"] !== "number") {
      throw new Error("latency_ms missing or non-numeric");
    }
  });

  it("parses date+docType+jurisdiction from query and propagates to the hook", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "06.23.26 agenda irvine",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    if (searchCall === undefined) throw new Error("expected a search call");
    expect(searchCall.meetingDate).toBe("2026-06-23");
    expect(searchCall.categoryPattern).toBe("%.agenda");
    expect(searchCall.jurisdictions).toStrictEqual(["irvine"]);

    expect(searchCall.tsquery).toBe("");
  });

  it("URL overrides win over parser-extracted facets per axis", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "06.23.26 agenda irvine",
      offset: 0,
      limit: 20,
      meetingDateOverride: "2025-01-01",
      docTypeOverride: "minutes",
      jurisdictionsOverride: ["iusd"],
      bodyOverride: "council",
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    if (searchCall === undefined) throw new Error("expected a search call");
    expect(searchCall.meetingDate).toBe("2025-01-01");
    expect(searchCall.categoryPattern).toBe("%.minutes");
    expect(searchCall.jurisdictions).toStrictEqual(["iusd"]);
    expect(searchCall.bodyPattern).toBe("%.council.%");
  });

  it("forwards a chosen set of agencies whole and keeps the parser's agency out of it", async () => {

    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "irvine budget",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: ["irwd", "oc-san"],
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    if (searchCall === undefined) throw new Error("expected a search call");
    expect(searchCall.jurisdictions).toStrictEqual(["irwd", "oc-san"]);
  });

  it("text-only query passes through with no facets and an empty embed slot", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "oak creek",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    await handlePublicSearch(hooks, productionDeadline(), params);

    const searchCall = calls.find((c) => c.tsquery !== undefined);
    if (searchCall === undefined) throw new Error("expected a search call");
    expect(searchCall.meetingDate).toBeUndefined();
    expect(searchCall.categoryPattern).toBeUndefined();
    expect(searchCall.jurisdictions).toBeUndefined();
    expect(searchCall.tsquery).toBe("'oak' & 'creek'");
  });

  it("empty FTS text + at least one facet skips the embed call but still calls the SECDEF function", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "06.23.26",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    const outcome = await handlePublicSearch(hooks, productionDeadline(), params);

    expect(outcome.embedMs).toBe(0);
    const searchCall = calls.find((c) => c.tsquery !== undefined);
    if (searchCall === undefined) throw new Error("expected a search call");
    expect(searchCall.tsquery).toBe("");
    expect(searchCall.meetingDate).toBe("2026-06-23");
    expect(searchCall.embedding).toBeUndefined();
  });

  it("empty FTS text + no facets short-circuits without calling the hook", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicSearchParams = {
      query: "   ",
      offset: 0,
      limit: 20,
      meetingDateOverride: undefined,
      docTypeOverride: undefined,
      jurisdictionsOverride: undefined,
      bodyOverride: undefined,
      sortOverride: undefined,
    };

    const outcome = await handlePublicSearch(hooks, productionDeadline(), params);

    expect(outcome.response.groups).toHaveLength(0);
    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([0, 0]);
    expect(outcome.embedMs).toBe(0);
    expect(outcome.sqlMs).toBe(0);
    expect(calls.filter((c) => c.tsquery !== undefined)).toHaveLength(0);
  });

  it("asks for the page's category links and attaches each hit's other bodies", async () => {

    const joint = makeSearchHit({
      documentId: "11111111-1111-1111-1111-111111111111",
      category: "irvine.council.attachment",
    });
    const { hooks, linkCalls } = buildFakeHooks({
      searchResults: [joint],
      searchTotal: 1,
      links: [
        { documentId: joint.documentId, category: "costa-mesa.council.attachment" },
      ],
    });

    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "flock safety" }));

    expect(linkCalls).toStrictEqual([[joint.documentId]]);
    expect(shownMatches(outcome.response)[0]?.alsoFiledUnder).toStrictEqual([
      {
        category: "costa-mesa.council.attachment",
        jurisdictionLabel: "Costa Mesa",
        bodyLabel: "Council",
        docTypeLabel: "Attachment",
      },
    ]);
  });

  it("does not ask for links when the page is empty", async () => {
    const { hooks, linkCalls } = buildFakeHooks({ searchResults: [], searchTotal: 0 });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "nonexistent" }));

    expect(linkCalls).toStrictEqual([]);
  });

  it("asks for links on the WIDENED page when the narrow search found nothing", async () => {

    const { hooks, calls, linkCalls } = buildFakeHooks({ searchResponder: zeroWhenFaceted });

    await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "video budget" }));

    expect(calls.filter((c) => c.tsquery !== undefined)).toHaveLength(2);
    expect(linkCalls).toStrictEqual([[makeSearchHit().documentId]]);
  });
});

