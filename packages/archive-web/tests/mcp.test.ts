import http from "node:http";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  handleArchiveMcpRequest,
  isArchiveMcpUrl,
} from "../src/mcp.js";
import { createArchiveReads } from "../src/reads-archive.js";
import type {
  ArchiveQueryClient,
  ArchiveQueryPool,
  ArchiveQueryResult,
} from "../src/reads-archive.js";
import { startArchiveServer } from "../src/server.js";
import type { ArchiveServerOptions, RunningArchiveServer } from "../src/server.js";

interface StreamableHttpClientTransportCtor {
  new (url: URL): Transport;
}

const nodeRequire = createRequire(import.meta.url);
const {
  StreamableHTTPClientTransport,
}: {
  readonly StreamableHTTPClientTransport: StreamableHttpClientTransportCtor;
} = nodeRequire("@modelcontextprotocol/sdk/client/streamableHttp.js");

const ARCHIVE_MCP_PATH = "/public/mcp";
const DOC_ID = "11111111-1111-4111-8111-111111111111";
const TENANT_ID = "22222222-2222-4222-8222-222222222222";
const PAGE_ID = "33333333-3333-4333-8333-333333333333";

const openServers: RunningArchiveServer[] = [];

afterEach(async () => {
  while (openServers.length > 0) {
    const srv = openServers.pop();
    if (srv !== undefined) await srv.close();
  }
});

function makeFixturePool(
  extraHandler?: (text: string, values?: readonly unknown[]) => Promise<ArchiveQueryResult> | null,
): { readonly pool: ArchiveQueryPool; readonly executedSql: string[] } {
  const executedSql: string[] = [];
  const handler = async (
    text: string,
    values?: readonly unknown[],
  ): Promise<ArchiveQueryResult> => {
    executedSql.push(text);
    if (extraHandler !== undefined) {
      const custom = extraHandler(text, values);
      if (custom !== null) return custom;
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
            jurisdiction: "irvine",
            body: "council",
            documents: 1,
            oldest_meeting_date: "2026-05-12",
            newest_meeting_date: "2026-05-12",
            last_ingested_at: "2026-05-13T00:00:00Z",
          },
        ],
      };
    }
    if (text.includes("archive_search(")) {
      return {
        rows: [
          {
            title: "Irvine Council Agenda",
            document_id: DOC_ID,
            page_number: 1,
            snippet: "Adoption of the <<budget>> resolution",
            rank: 0.42,
            total_count: "1",
            category: "irvine.council.agenda",
            source: "https://example.com/irvine-agenda.pdf",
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
    if (text.includes("public_search_words_all_dropped")) {
      return { rows: [{ dropped: false }] };
    }
    if (text.includes("FROM documents")) {
      if (values?.[0] !== DOC_ID) return { rows: [] };
      return {
        rows: [
          {
            id: DOC_ID,
            tenant_id: TENANT_ID,
            title: "Irvine Council Agenda",
            source: "https://example.com/irvine-agenda.pdf",
            page_count: 2,
            format: "pdf",
            category: "irvine.council.agenda",
            metadata: {},
            content_hash: "hash-1",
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
            content: "Item 1. Budget adoption discussion.",
            total_count: "2",
          },
        ],
      };
    }
    return { rows: [] };
  };

  const client: ArchiveQueryClient = { query: handler, release: () => undefined };
  return { pool: { connect: async () => client, query: handler }, executedSql };
}

async function bootTestServer(
  options: ArchiveServerOptions = {},
  extraHandler?: (text: string, values?: readonly unknown[]) => Promise<ArchiveQueryResult> | null,
): Promise<{
  readonly origin: string;
  readonly logs: readonly unknown[][];
  readonly executedSql: readonly string[];
}> {
  const logs: unknown[][] = [];
  const { pool, executedSql } = makeFixturePool(extraHandler);
  const reads = createArchiveReads(() => pool, (...args) => logs.push([...args]),
  );
  const running = await startArchiveServer({ host: "127.0.0.1", port: 0 }, reads, options);
  openServers.push(running);
  return { origin: `http://127.0.0.1:${String(running.port)}`, logs, executedSql };
}

function sendRawHttp(
  url: string,
  method: string,
  body?: string,
  headers: Readonly<Record<string, string>> = {},
): Promise<{
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}> {
  const parsed = new URL(url);
  return new Promise((resolvePromise, rejectPromise) => {
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolvePromise({
            status: Number(res.statusCode),
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
        res.on("error", rejectPromise);
      },
    );
    req.on("error", rejectPromise);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function readToolResult(result: unknown): { readonly isError: boolean; readonly text: string } {
  if (typeof result !== "object" || result === null || !("content" in result)) {
    throw new Error(`expected tool result object, got ${JSON.stringify(result)}`);
  }
  const { content } = result;
  if (!Array.isArray(content) || content.length !== 1) {
    throw new Error(`expected single content block, got ${JSON.stringify(content)}`);
  }
  const block: unknown = content[0];
  if (typeof block !== "object" || block === null || !("text" in block) || typeof block.text !== "string") {
    throw new Error(`expected text block, got ${JSON.stringify(block)}`);
  }
  const isError = "isError" in result && result.isError === true;
  return { isError, text: block.text };
}

describe("archive-web authless read-only /public/mcp endpoint", () => {
  it("lists read-only tools and matches the REST API on catalog, search, and document pages (A1)", async () => {
    const secretQuery = "SENTINEL_SUCCESS_QUERY_12345";
    const { origin, logs, executedSql } = await bootTestServer();
    const client = new Client({ name: "archive-mcp-test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}${ARCHIVE_MCP_PATH}`)));
    try {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name)).toEqual([
        "search_council_records",
        "read_document_pages",
        "list_council_catalog",
      ]);
      const searchTool = listed.tools.find((tool) => tool.name === "search_council_records");
      const limitProp = searchTool?.inputSchema.properties?.["limit"];
      expect(limitProp).toMatchObject({ default: 10 });
      for (const tool of listed.tools) {
        expect(tool.title).toBe(tool.annotations?.title);
        expect(tool.annotations?.readOnlyHint).toBe(true);
        expect(tool.annotations?.destructiveHint).toBe(false);
        expect(tool.annotations?.idempotentHint).toBe(true);
        expect(tool.annotations?.openWorldHint).toBe(false);
        expect(tool.inputSchema.additionalProperties).toBe(false);
      }

      const defaultSearch = readToolResult(
        await client.callTool({
          name: "search_council_records",
          arguments: { q: `${secretQuery} video` },
        }),
      );
      expect(defaultSearch.isError).toBe(false);
      expect(JSON.parse(defaultSearch.text)).toMatchObject({ limit: 10 });
      expect(logs.length).toBeGreaterThan(0);
      expect(JSON.stringify(logs)).not.toContain(secretQuery);
    expect(JSON.stringify(logs)).not.toContain("video");
      expect(JSON.stringify(logs)).not.toContain("video");

      const restCatalog = await sendRawHttp(`${origin}/public/catalog`, "GET");
      const mcpCatalog = readToolResult(
        await client.callTool({ name: "list_council_catalog", arguments: {} }),
      );
      expect(mcpCatalog.isError).toBe(false);
      expect(JSON.parse(mcpCatalog.text)).toEqual(JSON.parse(restCatalog.body));

      const restSearch = await sendRawHttp(
        `${origin}/public/search?q=budget&jurisdiction=irvine&body=council&type=agenda&date=2026-05-12&sort=relevance&limit=5&offset=0`,
        "GET",
      );
      const mcpSearch = readToolResult(
        await client.callTool({
          name: "search_council_records",
          arguments: {
            q: "budget",
            jurisdiction: "irvine",
            body: "council",
            type: "agenda",
            date: "2026-05-12",
            sort: "relevance",
            limit: 5,
            offset: 0,
          },
        }),
      );
      expect(mcpSearch.isError).toBe(false);
      expect(JSON.parse(mcpSearch.text)).toEqual(JSON.parse(restSearch.body));

      const restPages = await sendRawHttp(
        `${origin}/public/documents/${DOC_ID}/pages?offset=0&limit=5`,
        "GET",
      );
      const mcpPages = readToolResult(
        await client.callTool({
          name: "read_document_pages",
          arguments: { documentId: DOC_ID, offset: 0, limit: 5 },
        }),
      );
      expect(mcpPages.isError).toBe(false);
      expect(JSON.parse(mcpPages.text)).toEqual(JSON.parse(restPages.body));
    } finally {
      await client.close();
    }

    for (const sql of executedSql) {
      expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TRUNCATE)\b/i);
    }
    expect(isArchiveMcpUrl("/public/mcp")).toBe(true);
    expect(isArchiveMcpUrl("/mcp")).toBe(false);
    expect(isArchiveMcpUrl(undefined)).toBe(false);
  });

  it("refuses malformed calls, unknown tools, oversized requests (413), oversized answers, bad methods (405), and backend errors without logging request text (A2)", async () => {
    const secretQuery = "SECRET_PRIVATE_QUERY_TOKEN_98765";
    const { origin, logs } = await bootTestServer(
      {
        statementTimeoutMs: 1500,
        mcp: { maxRequestBytes: 512, maxResponseBytes: 80 },
      },
      (text, values) => {
        const argText = JSON.stringify(values ?? []);
        if (text.includes("archive_search(") && values?.[4] !== null && argText.includes("widen-mcp")) {
          return Promise.resolve({ rows: [] });
        }
        if (text.includes("archive_search(") && argText.includes("trigger-timeout")) {
          return Promise.reject(
            Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" }),
          );
        }
        if (text.includes("archive_search(") && argText.includes("trigger-boom")) {
          return Promise.reject(new Error("synthetic search db fault"));
        }
        if (text.includes("FROM document_pages") && argText.includes("20")) {
          return Promise.reject(new Error("synthetic pages db fault"));
        }
        if (text.includes("archive_catalog(") && logs.length > 0) {
          return Promise.reject(new Error("synthetic catalog db fault"));
        }
        return null;
      },
    );

    const preflight = await sendRawHttp(`${origin}${ARCHIVE_MCP_PATH}`, "OPTIONS");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe("*");

    const getRes = await sendRawHttp(`${origin}${ARCHIVE_MCP_PATH}`, "GET");
    expect(getRes.status).toBe(405);
    expect(getRes.headers["allow"]).toBe("POST, OPTIONS");

    const tooLarge = await sendRawHttp(
      `${origin}${ARCHIVE_MCP_PATH}`,
      "POST",
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { pad: "x".repeat(1024) } }),
      { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    );
    expect(tooLarge.status).toBe(413);

    const client = new Client({ name: "archive-mcp-test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}${ARCHIVE_MCP_PATH}`)));
    try {
      const unknown = readToolResult(
        await client.callTool({ name: "drop_all_tables", arguments: {} }),
      );
      expect(unknown.isError).toBe(true);
      expect(unknown.text).toContain("Tool drop_all_tables not found");

      const unexpectedArg = readToolResult(
        await client.callTool({ name: "list_council_catalog", arguments: { extra: 1 } }),
      );
      expect(unexpectedArg.isError).toBe(true);
      expect(unexpectedArg.text).toContain("Unrecognized key");

      const emptySearch = readToolResult(
        await client.callTool({ name: "search_council_records", arguments: {} }),
      );
      expect(emptySearch.isError).toBe(true);
      expect(emptySearch.text).toContain("query parameter 'q' is required");

      const badDocId = readToolResult(
        await client.callTool({ name: "read_document_pages", arguments: { documentId: "not-a-uuid" } }),
      );
      expect(badDocId.isError).toBe(true);
      expect(badDocId.text).toContain("document id");

      const missingDoc = readToolResult(
        await client.callTool({
          name: "read_document_pages",
          arguments: { documentId: "99999999-9999-4999-8999-999999999999" },
        }),
      );
      expect(missingDoc.isError).toBe(true);
      expect(missingDoc.text).toBe("document not found");

      const oversizedAnswer = readToolResult(
        await client.callTool({ name: "search_council_records", arguments: { q: `widen-mcp video ${secretQuery}` } }),
      );
      expect(oversizedAnswer.isError).toBe(true);
      expect(oversizedAnswer.text).toContain("response exceeds maximum allowed size (80 bytes)");

      const timedOut = readToolResult(
        await client.callTool({
          name: "search_council_records",
          arguments: { q: `trigger-timeout ${secretQuery}` },
        }),
      );
      expect(timedOut.isError).toBe(true);
      expect(timedOut.text).toContain("took longer than 2 seconds");

      const searchFault = readToolResult(
        await client.callTool({
          name: "search_council_records",
          arguments: { q: `trigger-boom ${secretQuery}` },
        }),
      );
      expect(searchFault.isError).toBe(true);
      expect(searchFault.text).toBe("internal archive search error");

      const pagesFault = readToolResult(
        await client.callTool({
          name: "read_document_pages",
          arguments: { documentId: DOC_ID, limit: 20 },
        }),
      );
      expect(pagesFault.isError).toBe(true);
      expect(pagesFault.text).toBe("internal archive document read error");

      const catalogFault = readToolResult(
        await client.callTool({ name: "list_council_catalog", arguments: {} }),
      );
      expect(catalogFault.isError).toBe(true);
      expect(catalogFault.text).toBe("internal archive catalog error");
    } finally {
      await client.close();
    }

    expect(JSON.stringify(logs)).not.toContain(secretQuery);
    expect(JSON.stringify(logs)).not.toContain("video");

    const { pool } = makeFixturePool();
    const reads = createArchiveReads(() => pool, () => undefined);
    const directServer = http.createServer((req, res) => {
      void handleArchiveMcpRequest(req, res, reads);
    });
    await new Promise<void>((resolvePromise) => directServer.listen(0, "127.0.0.1", resolvePromise));
    const addr = directServer.address();
    if (addr === null || typeof addr === "string") throw new Error("expected TCP address");
    try {
      const res = await sendRawHttp(
        `http://127.0.0.1:${String(addr.port)}${ARCHIVE_MCP_PATH}`,
        "POST",
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
        { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      );
      expect(res.status).toBe(200);
      expect(res.body).toContain("search_council_records");
    } finally {
      await new Promise<void>((resolvePromise) => directServer.close(() => resolvePromise()));
    }
  });
});
