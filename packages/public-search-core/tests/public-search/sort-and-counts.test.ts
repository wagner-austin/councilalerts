import {
  describe,
  expect,
  it,
} from "vitest";
import {
  PublicSearchSort,
} from "@councilalerts/db";
import {
  handlePublicSearch,
} from "../../src/public-search.js";
import {
  buildFakeHooks,
  productionDeadline,
  searchParams,
} from "./_harness.js";

describe("handlePublicSearch -- the order", () => {
  it("searches newest first by default when nothing asks for relevance", async () => {
    const { hooks, calls } = buildFakeHooks();
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "budget" }));
    expect(calls[0]?.sort).toBe(PublicSearchSort.Date);
    expect(outcome.response.sort).toBe("date");
  });

  it("searches by relevance when the request says sort=relevance", async () => {
    const { hooks, calls } = buildFakeHooks();
    const outcome = await handlePublicSearch(
      hooks,
      productionDeadline(),
      searchParams({ query: "budget", sortOverride: PublicSearchSort.Relevance }),
    );
    expect(calls[0]?.sort).toBe(PublicSearchSort.Relevance);
    expect(calls[0]?.tsquery).toBe("'budget'");
    expect(outcome.response.sort).toBe("relevance");
  });

  it("searches newest first when the request says sort=date", async () => {
    const { hooks, calls } = buildFakeHooks();
    const outcome = await handlePublicSearch(
      hooks,
      productionDeadline(),
      searchParams({ query: "budget", sortOverride: PublicSearchSort.Date }),
    );
    expect(calls[0]?.sort).toBe(PublicSearchSort.Date);
    expect(calls[0]?.tsquery).toBe("'budget'");
    expect(outcome.response.sort).toBe("date");
  });

  it("turns quoted phrases into adjacent phrase tsquery clauses while requiring all words", async () => {
    const { hooks, calls } = buildFakeHooks();
    await handlePublicSearch(
      hooks,
      productionDeadline(),
      searchParams({ query: '"affordable housing" irvine zoning' }),
    );
    expect(calls[0]?.tsquery).toBe("'affordable' <-> 'housing' & 'zoning'");
    expect(calls[0]?.jurisdictions).toStrictEqual(["irvine"]);
    expect(calls[0]?.sort).toBe(PublicSearchSort.Date);
  });

  it("reads a sort-hint word as newest first and does not search for it", async () => {
    const { hooks, calls } = buildFakeHooks();
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "latest budget" }));
    expect(calls[0]?.sort).toBe(PublicSearchSort.Date);
    expect(calls[0]?.tsquery).toBe("'budget'");
    expect(outcome.response.sort).toBe("date");
  });

  it("lets an explicit sort win over a sort-hint word", async () => {
    const { hooks, calls } = buildFakeHooks();
    await handlePublicSearch(
      hooks,
      productionDeadline(),
      searchParams({ query: "latest budget", sortOverride: PublicSearchSort.Relevance }),
    );
    expect(calls[0]?.sort).toBe(PublicSearchSort.Relevance);
  });

  it("lists the newest documents for a query of only 'latest', with no embedding", async () => {

    const { hooks, calls, embedCalls, droppedCalls } = buildFakeHooks({ searchTotal: 58007, searchJurisdictions: 10 });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "latest" }));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.tsquery).toBe("");
    expect(calls[0]?.sort).toBe(PublicSearchSort.Date);
    expect(embedCalls).toStrictEqual([]);
    expect(droppedCalls).toStrictEqual([]);

    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([58007, 58007]);
    expect(outcome.response.matchingJurisdictions).toBe(10);
    expect(outcome.response.sort).toBe("date");
  });
});

describe("handlePublicSearch -- the jurisdiction count", () => {
  it("passes the search function's jurisdiction count to the response", async () => {
    const { hooks } = buildFakeHooks({ searchTotal: 368, searchJurisdictions: 7 });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "budget" }));
    expect(outcome.response.matchingDocuments).toBe(368);
    expect(outcome.response.matchingJurisdictions).toBe(7);
  });

  it("answers zero jurisdictions on the empty short-circuit", async () => {
    const { hooks, calls } = buildFakeHooks();
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "&&&" }));
    expect(calls).toHaveLength(0);
    expect(outcome.response.matchingJurisdictions).toBe(0);
    expect(outcome.response.wordsTooCommon).toBe(false);
    expect(outcome.response.sort).toBe("date");
  });
});

describe("handlePublicSearch -- words too common to search", () => {
  it("asks the stopword hook about a search with words that found nothing, and says so", async () => {
    const { hooks, droppedCalls } = buildFakeHooks({ searchTotal: 0, searchResults: [], wordsAllDropped: true });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "most" }));
    expect(droppedCalls).toStrictEqual(["'most'"]);
    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([0, 0]);
    expect(outcome.response.wordsTooCommon).toBe(true);
  });

  it("keeps an ordinary zero an ordinary zero when a word survives", async () => {
    const { hooks, droppedCalls } = buildFakeHooks({ searchTotal: 0, searchResults: [], wordsAllDropped: false });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "zzzunfound" }));
    expect(droppedCalls).toStrictEqual(["'zzzunfound'"]);
    expect(outcome.response.wordsTooCommon).toBe(false);
  });

  it("does not ask when the search found something", async () => {
    const { hooks, droppedCalls } = buildFakeHooks({ wordsAllDropped: true });
    const outcome = await handlePublicSearch(hooks, productionDeadline(), searchParams({ query: "budget" }));
    expect(droppedCalls).toStrictEqual([]);
    expect(outcome.response.wordsTooCommon).toBe(false);
  });

  it("does not ask about a filter-only listing that found nothing", async () => {
    const { hooks, droppedCalls } = buildFakeHooks({ searchTotal: 0, searchResults: [], wordsAllDropped: true });
    const outcome = await handlePublicSearch(
      hooks,
      productionDeadline(),
      searchParams({ query: "", jurisdictionsOverride: ["irvine"] }),
    );
    expect(droppedCalls).toStrictEqual([]);
    expect(outcome.response.wordsTooCommon).toBe(false);
  });
});
