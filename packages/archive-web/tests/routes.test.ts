import { describe, expect, it } from "vitest";
import {
  PUBLIC_SEARCH_TIMEOUT_CODE,
  PUBLIC_SEARCH_TIMEOUT_STATUS,
} from "@councilalerts/public-search-core";
import { createArchiveReads } from "../src/reads-archive.js";
import type { ArchiveQueryClient, ArchiveQueryPool, ArchiveQueryResult } from "../src/reads-archive.js";
import {
  ARCHIVE_GET_CACHE_CONTROL,
  ARCHIVE_NO_STORE_CACHE_CONTROL,
  createArchiveApp,
} from "../src/routes.js";
import type { ArchiveRouteOptions } from "../src/routes.js";

const DOC_ID = "11111111-1111-4111-8111-111111111111";
const TENANT_ID = "22222222-2222-4222-8222-222222222222";
const PAGE_ID = "33333333-3333-4333-8333-333333333333";

function makePool(
  handler: (text: string, values?: readonly unknown[]) => Promise<ArchiveQueryResult>,
): ArchiveQueryPool {
  const client: ArchiveQueryClient = {
    query: handler,
    release: () => undefined,
  };
  return {
    connect: async () => client,
    query: handler,
  };
}

async function dispatch(
  method: string,
  url: string | undefined,
  handler: (text: string, values?: readonly unknown[]) => Promise<ArchiveQueryResult>,
  options: ArchiveRouteOptions = { siteOrigin: "https://example.com" },
): Promise<{
  readonly res: { readonly status: number; readonly headers: Headers; readonly body: string };
  readonly logs: readonly unknown[][];
}> {
  const logs: unknown[][] = [];
  const pool = makePool(handler);
  const reads = createArchiveReads(() => pool, (...args) => logs.push([...args]));
  const app = createArchiveApp(reads, options);
  const response = await app.request(url ?? "/", { method });
  const body = await response.text();
  return { res: { status: response.status, headers: response.headers, body }, logs };
}

describe("archive-web routes", () => {
  it("returns 404 for GET /public/meetings/upcoming, POST /public/telemetry, and unknown paths", async () => {
    const empty = async (): Promise<ArchiveQueryResult> => ({ rows: [] });

    const upcoming = await dispatch("GET", "/public/meetings/upcoming", empty);
    expect(upcoming.res.status).toBe(404);
    expect(JSON.parse(upcoming.res.body)).toEqual({ error: "not found" });

    const telemetry = await dispatch("POST", "/public/telemetry", empty);
    expect(telemetry.res.status).toBe(404);
    expect(JSON.parse(telemetry.res.body)).toEqual({ error: "not found" });

    const root = await dispatch("GET", undefined, empty);
    expect(root.res.status).toBe(404);
  });

  it("serves GET /healthz with 200 and rejects non-GET with 405", async () => {
    const empty = async (): Promise<ArchiveQueryResult> => ({ rows: [] });
    const ok = await dispatch("GET", "/healthz", empty);
    expect(ok.res.status).toBe(200);
    expect(ok.res.headers.get("cache-control")).toBe(ARCHIVE_NO_STORE_CACHE_CONTROL);
    expect(JSON.parse(ok.res.body)).toEqual({ status: "ok" });

    const post = await dispatch("POST", "/healthz", empty);
    expect(post.res.status).toBe(405);
  });

  it("serves /public/search and /public/search.html for GET, OPTIONS, 405, 400, 503 timeout, and 500 error", async () => {
    const empty = async (text: string): Promise<ArchiveQueryResult> => {
      if (text.includes("public_search_words_all_dropped")) {
        return { rows: [{ dropped: false }] };
      }
      return { rows: [] };
    };

    for (const path of ["/public/search", "/public/search.html"]) {
      const preflight = await dispatch("OPTIONS", path, empty);
      expect(preflight.res.status).toBe(204);
      expect(preflight.res.headers.get("access-control-allow-origin")).toBe("*");

      const badMethod = await dispatch("POST", path, empty);
      expect(badMethod.res.status).toBe(405);

      const badParams = await dispatch("GET", `${path}?limit=999`, empty);
      expect(badParams.res.status).toBe(400);
    }

    const okJson = await dispatch("GET", "/public/search?q=budget", empty);
    expect(okJson.res.status).toBe(200);
    expect(okJson.res.headers.get("cache-control")).toBe(ARCHIVE_GET_CACHE_CONTROL);
    expect(okJson.res.headers.get("server-timing")).toMatch(/^sql;dur=\d+, total;dur=\d+$/);

    const okHtml = await dispatch("GET", "/public/search.html?q=budget", empty);
    expect(okHtml.res.status).toBe(200);
    expect(okHtml.res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(okHtml.res.body).toContain("<!DOCTYPE html>");

    const timeoutHandler = async (text: string): Promise<ArchiveQueryResult> => {
      if (text.includes("archive_search(")) {
        const err = new Error("canceling statement due to statement timeout") as Error & { code: string };
        err.code = "57014";
        throw err;
      }
      return { rows: [] };
    };

    const timeoutJson = await dispatch("GET", "/public/search?q=slow", timeoutHandler, {
      statementTimeoutMs: 2000,
      siteOrigin: "https://example.com",
    });
    expect(timeoutJson.res.status).toBe(PUBLIC_SEARCH_TIMEOUT_STATUS);
    expect(JSON.parse(timeoutJson.res.body)).toMatchObject({
      error: PUBLIC_SEARCH_TIMEOUT_CODE,
      budgetMs: 2000,
    });

    const timeoutHtml = await dispatch("GET", "/public/search.html?q=slow", timeoutHandler, {
      statementTimeoutMs: 2000,
      siteOrigin: "https://example.com",
    });
    expect(timeoutHtml.res.status).toBe(PUBLIC_SEARCH_TIMEOUT_STATUS);
    expect(timeoutHtml.res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(timeoutHtml.res.body).toContain("Search timed out");

    const boomHandler = async (text: string): Promise<ArchiveQueryResult> => {
      if (text.includes("archive_search(")) {
        throw "db unreachable";
      }
      return { rows: [] };
    };
    const errJson = await dispatch("GET", "/public/search?q=boom", boomHandler);
    expect(errJson.res.status).toBe(500);
    expect(errJson.logs.some((entry) => entry[0] === "Archive search error:")).toBe(true);

    const errHtml = await dispatch("GET", "/public/search.html?q=boom", boomHandler);
    expect(errHtml.res.status).toBe(500);
    expect(errHtml.logs.some((entry) => entry[0] === "Archive search HTML error:")).toBe(true);
  });

  it("never writes search words or recognized facet words to any log line across /public/search and /public/search.html", async () => {
    const sentinel = "SENTINEL_ROUTE_QUERY_TERM";
    const facet = "video";
    const encoded = encodeURIComponent(`${sentinel} ${facet}`);
    const widenHandler = async (
      text: string,
      values?: readonly unknown[],
    ): Promise<ArchiveQueryResult> => {
      if (text.includes("public_search_words_all_dropped")) {
        return { rows: [{ dropped: false }] };
      }
      if (text.includes("archive_search(") && values?.[4] !== null) {
        return { rows: [] };
      }
      return { rows: [] };
    };
    const timeoutHandler = async (text: string): Promise<ArchiveQueryResult> => {
      if (text.includes("archive_search(")) {
        const err = new Error("canceling statement due to statement timeout") as Error & { code: string };
        err.code = "57014";
        throw err;
      }
      return { rows: [] };
    };
    const boomHandler = async (text: string): Promise<ArchiveQueryResult> => {
      if (text.includes("archive_search(")) {
        throw new Error("synthetic db failure");
      }
      return { rows: [] };
    };

    for (const path of ["/public/search", "/public/search.html"]) {
      const ok = await dispatch("GET", `${path}?q=${encoded}`, widenHandler);
      expect(ok.res.status).toBe(200);
      expect(ok.logs.length).toBeGreaterThan(0);
      expect(JSON.stringify(ok.logs)).not.toContain(sentinel);
      expect(JSON.stringify(ok.logs)).not.toContain(facet);

      const timedOut = await dispatch("GET", `${path}?q=${encoded}`, timeoutHandler, {
        statementTimeoutMs: 2000,
        siteOrigin: "https://example.com",
      });
      expect(timedOut.res.status).toBe(PUBLIC_SEARCH_TIMEOUT_STATUS);
      expect(timedOut.logs.length).toBeGreaterThan(0);
      expect(JSON.stringify(timedOut.logs)).not.toContain(sentinel);
      expect(JSON.stringify(timedOut.logs)).not.toContain(facet);

      const errored = await dispatch("GET", `${path}?q=${encoded}`, boomHandler);
      expect(errored.res.status).toBe(500);
      expect(errored.logs.length).toBeGreaterThan(0);
      expect(JSON.stringify(errored.logs)).not.toContain(sentinel);
      expect(JSON.stringify(errored.logs)).not.toContain(facet);
    }
  });

  it("serves /public/catalog for GET, OPTIONS, 405, and 500 error", async () => {
    const catalogHandler = async (text: string): Promise<ArchiveQueryResult> => {
      if (text.includes("archive_catalog(")) {
        return {
          rows: [
            {
              level: "all",
              category: null,
              jurisdiction: null,
              body: null,
              documents: 4,
              oldest_meeting_date: "2026-01-01",
              newest_meeting_date: "2026-05-12",
              last_ingested_at: "2026-05-13T00:00:00Z",
            },
          ],
        };
      }
      return { rows: [] };
    };

    expect((await dispatch("OPTIONS", "/public/catalog", catalogHandler)).res.status).toBe(204);
    expect((await dispatch("POST", "/public/catalog", catalogHandler)).res.status).toBe(405);

    const ok = await dispatch("GET", "/public/catalog", catalogHandler);
    expect(ok.res.status).toBe(200);
    expect(ok.res.headers.get("cache-control")).toBe(ARCHIVE_GET_CACHE_CONTROL);
    expect(JSON.parse(ok.res.body)).toMatchObject({ documents: 4 });

    const fail = await dispatch("GET", "/public/catalog", async () => {
      throw new Error("catalog down");
    });
    expect(fail.res.status).toBe(500);
    expect(fail.logs).toEqual([["Archive catalog error:", "catalog down"]]);
  });

  it("serves /public/documents/:id/pages for GET, OPTIONS, 405, 400, 404, and 500", async () => {
    const docHandler = async (text: string): Promise<ArchiveQueryResult> => {
      if (text.includes("FROM documents")) {
        return {
          rows: [
            {
              id: DOC_ID,
              tenant_id: TENANT_ID,
              title: "Irvine Council Agenda",
              source: "https://example.com/a.pdf",
              page_count: 1,
              format: "pdf",
              category: "irvine.council.agenda",
              metadata: {},
              content_hash: "hash",
              created_at: new Date("2026-05-12T00:00:00Z"),
              meeting_date: "2026-05-12",
            },
          ],
        };
      }
      if (text.includes("FROM document_pages")) {
        return {
          rows: [
            {
              id: PAGE_ID,
              document_id: DOC_ID,
              page_number: 1,
              content: "Full agenda text",
              total_count: "1",
            },
          ],
        };
      }
      return { rows: [] };
    };

    expect((await dispatch("OPTIONS", `/public/documents/${DOC_ID}/pages`, docHandler)).res.status).toBe(204);
    expect((await dispatch("POST", `/public/documents/${DOC_ID}/pages`, docHandler)).res.status).toBe(405);
    expect((await dispatch("GET", "/public/documents/not-a-uuid/pages", docHandler)).res.status).toBe(400);

    const ok = await dispatch("GET", `/public/documents/${DOC_ID}/pages?limit=5&offset=0`, docHandler);
    expect(ok.res.status).toBe(200);
    expect(JSON.parse(ok.res.body)).toMatchObject({
      document: { id: DOC_ID, title: "Irvine Council Agenda" },
      pages: [{ pageNumber: 1, content: "Full agenda text" }],
      total: 1,
    });

    const missing = await dispatch("GET", `/public/documents/${DOC_ID}/pages`, async () => ({
      rows: [],
    }));
    expect(missing.res.status).toBe(404);
    expect(JSON.parse(missing.res.body)).toEqual({ error: "document not found" });

    const err = await dispatch("GET", `/public/documents/${DOC_ID}/pages`, async () => {
      throw new Error("disk failure");
    });
    expect(err.res.status).toBe(500);
    expect(err.logs).toEqual([["Archive document pages error:", "disk failure"]]);
  });
});
