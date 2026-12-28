import { describe, expect, it } from "vitest";
import {
  PublicSearchSort,
  PublicSearchTimeoutError,
  startPublicSearchDeadline,
} from "@councilalerts/public-search-core";
import {
  ARCHIVE_HNSW_EF_SEARCH,
  createArchiveReads,
} from "../src/reads-archive.js";
import type {
  ArchiveQueryClient,
  ArchiveQueryPool,
  ArchiveQueryResult,
} from "../src/reads-archive.js";

const DOC_ID = "11111111-1111-4111-8111-111111111111";
const TENANT_ID = "22222222-2222-4222-8222-222222222222";
const PAGE_ID = "33333333-3333-4333-8333-333333333333";
const CANONICAL_ID = "44444444-4444-4444-8444-444444444444";

interface RecordedStatement {
  readonly text: string;
  readonly values: readonly unknown[] | undefined;
}

class RecordingArchiveClient implements ArchiveQueryClient {
  readonly statements: RecordedStatement[] = [];
  released = 0;

  constructor(
    private readonly handler: (
      text: string,
      values?: readonly unknown[],
    ) => Promise<ArchiveQueryResult>,
  ) {}

  async query(
    text: string,
    values?: readonly unknown[],
  ): Promise<ArchiveQueryResult> {
    this.statements.push({ text, values });
    return await this.handler(text, values);
  }

  release(): void {
    this.released += 1;
  }
}

class RecordingArchivePool implements ArchiveQueryPool {
  readonly poolStatements: RecordedStatement[] = [];
  readonly clients: RecordingArchiveClient[] = [];

  constructor(
    private readonly handler: (
      text: string,
      values?: readonly unknown[],
    ) => Promise<ArchiveQueryResult>,
  ) {}

  async connect(): Promise<ArchiveQueryClient> {
    const client = new RecordingArchiveClient(this.handler);
    this.clients.push(client);
    return client;
  }

  async query(
    text: string,
    values?: readonly unknown[],
  ): Promise<ArchiveQueryResult> {
    this.poolStatements.push({ text, values });
    return await this.handler(text, values);
  }
}

describe("createArchiveReads", () => {
  it("wraps archive_search in BEGIN, statement_timeout, SET LOCAL hnsw.ef_search = 200, and COMMIT", async () => {
    const pool = new RecordingArchivePool(async (text) => {
      if (text.includes("archive_search(")) {
        return {
          rows: [
            {
              title: "Irvine City Council Agenda",
              document_id: DOC_ID,
              page_number: 1,
              snippet: "Item <<budget>>",
              rank: 0.8,
              total_count: "1",
              category: "irvine.council.agenda",
              source: "https://example.com/a.pdf",
              first_page_timestamp: null,
              deep_link_seconds: null,
              meeting_date: "2026-05-12",
              meeting_links: [],
              home_meeting_id: null,
              group_match_count: "1",
              total_groups: "1",
              matching_pages: [1],
              matching_page_count: 1,
              matching_documents: "1",
              matching_jurisdictions: "1",
            },
          ],
        };
      }
      return { rows: [] };
    });

    const reads = createArchiveReads(
      () => pool,
      async () => "[0,1]",
      () => undefined,
    );
    const result = await reads.searchPublicPool(
      reads.getPool(),
      "budget",
      "[0,1]",
      10,
      0,
      "2026-05-12",
      "%.agenda",
      ["irvine"],
      "%.council.%",
      ["irvine.council.agenda"],
      "2020-01-01",
      PublicSearchSort.Relevance,
      startPublicSearchDeadline(5000),
    );

    expect(result.rows).toHaveLength(1);
    expect(result.totalGroups).toBe(1);
    expect(pool.clients).toHaveLength(1);
    const client = pool.clients[0];
    expect(client?.released).toBe(1);
    expect(client?.statements.map((s) => s.text)).toEqual([
      "BEGIN",
      "SELECT set_config('statement_timeout', $1, TRUE)",
      `SET LOCAL hnsw.ef_search = ${String(ARCHIVE_HNSW_EF_SEARCH)}`,
      "SELECT * FROM archive_search($1, $2::halfvec(384), $3, $4, $5::date, $6, $7::text[], $8, $9::text[], $10)",
      "COMMIT",
    ]);
    expect(client?.statements[3]?.values).toEqual([
      "budget",
      "[0,1]",
      10,
      0,
      "2026-05-12",
      "%.agenda",
      ["irvine"],
      "%.council.%",
      ["irvine.council.agenda"],
      "relevance",
    ]);
  });

  it("passes SQL nulls for omitted facets and maps SQLSTATE 57014 to PublicSearchTimeoutError after ROLLBACK", async () => {
    const pool = new RecordingArchivePool(async (text) => {
      if (text.includes("archive_search(")) {
        const pgErr = Object.assign(new Error("query canceled"), { code: "57014" });
        throw pgErr;
      }
      return { rows: [] };
    });

    const reads = createArchiveReads(
      () => pool,
      async () => undefined,
      () => undefined,
    );
    await expect(
      reads.searchPublicPool(
        pool,
        "",
        undefined,
        10,
        0,
        undefined,
        undefined,
        undefined,
        undefined,
        ["irvine.council.agenda"],
        "2020-01-01",
        PublicSearchSort.Date,
        startPublicSearchDeadline(2500),
      ),
    ).rejects.toBeInstanceOf(PublicSearchTimeoutError);

    const client = pool.clients[0];
    expect(client?.released).toBe(1);
    expect(client?.statements[3]?.values?.slice(1, 8)).toEqual([
      null,
      10,
      0,
      null,
      null,
      null,
      null,
    ]);
    expect(client?.statements.at(-1)?.text).toBe("ROLLBACK");
  });

  it("handles BEGIN failure without ROLLBACK, logs ROLLBACK failure, and rethrows non-timeout errors", async () => {
    const logs: unknown[][] = [];
    const beginFailPool = new RecordingArchivePool(async (text) => {
      if (text === "BEGIN") throw "connection lost";
      return { rows: [] };
    });
    const readsA = createArchiveReads(
      () => beginFailPool,
      async () => undefined,
      (...args) => logs.push([...args]),
    );
    await expect(
      readsA.searchPublicPool(
        beginFailPool,
        "q",
        undefined,
        10,
        0,
        undefined,
        undefined,
        undefined,
        undefined,
        ["irvine.council.agenda"],
        "2020-01-01",
        PublicSearchSort.Relevance,
        startPublicSearchDeadline(5000),
      ),
    ).rejects.toThrow(/connection lost/);
    expect(beginFailPool.clients[0]?.statements.map((s) => s.text)).toEqual(["BEGIN"]);
    expect(beginFailPool.clients[0]?.released).toBe(1);

    const rollbackFailPool = new RecordingArchivePool(async (text) => {
      if (text.includes("archive_search(")) {
        throw Object.assign(new Error("syntax error"), { code: "42601" });
      }
      if (text === "ROLLBACK") throw new Error("socket closed");
      return { rows: [] };
    });
    const readsB = createArchiveReads(
      () => rollbackFailPool,
      async () => undefined,
      (...args) => logs.push([...args]),
    );
    await expect(
      readsB.searchPublicPool(
        rollbackFailPool,
        "q",
        undefined,
        10,
        0,
        undefined,
        undefined,
        undefined,
        undefined,
        ["irvine.council.agenda"],
        "2020-01-01",
        PublicSearchSort.Relevance,
        startPublicSearchDeadline(5000),
      ),
    ).rejects.toThrow(/syntax error/);
    expect(logs).toEqual([["Archive search rollback error:", "socket closed"]]);

    const plainErrPool = new RecordingArchivePool(async (text) => {
      if (text.includes("archive_search(")) throw new Error("plain failure");
      return { rows: [] };
    });
    const readsC = createArchiveReads(
      () => plainErrPool,
      async () => undefined,
      () => undefined,
    );
    await expect(
      readsC.searchPublicPool(
        plainErrPool,
        "q",
        undefined,
        10,
        0,
        undefined,
        undefined,
        undefined,
        undefined,
        ["irvine.council.agenda"],
        "2020-01-01",
        PublicSearchSort.Relevance,
        startPublicSearchDeadline(5000),
      ),
    ).rejects.toThrow(/plain failure/);
  });

  it("queries archive_catalog, stopwords, category links, pages, document, and redirects", async () => {
    const pool = new RecordingArchivePool(async (text) => {
      if (text.includes("public_search_words_all_dropped")) {
        return { rows: [{ dropped: true }] };
      }
      if (text.includes("archive_catalog(")) {
        return {
          rows: [
            {
              level: "all",
              category: null,
              jurisdiction: null,
              body: null,
              documents: 1,
              oldest_meeting_date: "2026-05-12",
              newest_meeting_date: "2026-05-12",
              last_ingested_at: "2026-05-13T00:00:00Z",
            },
            {
              level: "category",
              category: "irvine.council.agenda",
              jurisdiction: null,
              body: null,
              documents: 1,
              oldest_meeting_date: "2026-05-12",
              newest_meeting_date: "2026-05-12",
              last_ingested_at: "2026-05-13T00:00:00Z",
            },
          ],
        };
      }
      if (text.includes("document_category_links")) {
        return {
          rows: [{ document_id: DOC_ID, category: "irvine.great-park.agenda" }],
        };
      }
      if (text.includes("FROM document_pages")) {
        return {
          rows: [
            {
              id: PAGE_ID,
              document_id: DOC_ID,
              page_number: 1,
              content: "Hello archive",
              total_count: "1",
            },
          ],
        };
      }
      if (text.includes("FROM documents")) {
        return {
          rows: [
            {
              id: DOC_ID,
              tenant_id: TENANT_ID,
              title: "Agenda",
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
      if (text.includes("FROM document_tombstones")) {
        return {
          rows: [
            {
              id: DOC_ID,
              canonical_id: CANONICAL_ID,
              deleted_at: "2026-05-13T00:00:00Z",
              reason: "duplicate",
            },
          ],
        };
      }
      return { rows: [] };
    });

    const reads = createArchiveReads(
      () => pool,
      async () => undefined,
      () => undefined,
    );

    expect(await reads.queryWordsAllDropped(pool, "most")).toBe(true);
    await expect(
      reads.catalogPublicPool(pool, [], "2020-01-01"),
    ).rejects.toThrow(/non-empty allowlist/);
    const catalog = await reads.catalogPublicPool(
      pool,
      ["irvine.council.agenda"],
      "2020-01-01",
    );
    expect(catalog.categories).toHaveLength(1);
    expect(catalog.distinct).toEqual([{ jurisdiction: null, body: null, documents: 1 }]);

    expect(await reads.listCategoryLinks(pool, [])).toEqual([]);
    expect(await reads.listCategoryLinks(pool, [DOC_ID])).toEqual([
      { documentId: DOC_ID, category: "irvine.great-park.agenda" },
    ]);

    const pages = await reads.readDocumentPages(pool, DOC_ID, 0, 10);
    expect(pages.total).toBe(1);
    expect(pages.rows[0]?.content).toBe("Hello archive");

    const doc = await reads.getDocumentById(pool, DOC_ID);
    expect(doc?.id).toBe(DOC_ID);

    const redirect = await reads.getDocumentRedirect(pool, DOC_ID);
    expect(redirect?.canonicalId).toBe(CANONICAL_ID);
  });
});
