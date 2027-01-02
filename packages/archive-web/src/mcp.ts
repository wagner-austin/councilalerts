import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  MAX_SEARCH_LIMIT,
  PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS,
  PublicSearchTimeoutError,
  decodePublicDocumentPagesParams,
  decodePublicSearchParams,
  encodePublicSearchTimeout,
  formatErrorChain,
  handlePublicCatalog,
  handlePublicDocumentPages,
  handlePublicSearch,
  startPublicSearchDeadline,
} from "@councilalerts/public-search-core";
import type { PublicSearchReads } from "@councilalerts/public-search-core";

interface StreamableHttpServerTransportInstance extends Transport {
  handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void>;
}

interface StreamableHttpServerTransportCtor {
  new (options: {
    readonly enableJsonResponse: true;
    readonly maxRequestBodySize: number;
  }): StreamableHttpServerTransportInstance;
}

const nodeRequire = createRequire(import.meta.url);
const {
  StreamableHTTPServerTransport,
}: {
  readonly StreamableHTTPServerTransport: StreamableHttpServerTransportCtor;
} = nodeRequire("@modelcontextprotocol/sdk/server/streamableHttp.js");

const ARCHIVE_MCP_PATH = "/public/mcp";

const ARCHIVE_MCP_SERVER_INFO = Object.freeze({
  name: "councilalerts-archive",
  version: "1.0.0",
});

const DEFAULT_MCP_MAX_REQUEST_BYTES = 16_384;

const DEFAULT_MCP_MAX_RESPONSE_BYTES = 120_000;

const DEFAULT_MCP_SEARCH_LIMIT = 10;

export interface ArchiveMcpOptions {
  readonly statementTimeoutMs?: number;
  readonly maxRequestBytes?: number;
  readonly maxResponseBytes?: number;
}

const READ_ONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

const SEARCH_INPUT_SCHEMA = z
  .object({
    q: z.string().describe("Keyword or natural-language search query.").optional(),
    jurisdiction: z
      .string()
      .describe("Comma-separated city slug(s) from list_council_catalog, e.g. 'irvine'.")
      .optional(),
    body: z
      .string()
      .describe("Body slug from list_council_catalog, e.g. 'council'.")
      .optional(),
    type: z
      .string()
      .describe("Document type slug: agenda, minutes, staff-report, transcript, or attachment.")
      .optional(),
    date: z
      .string()
      .describe("Meeting date filter in YYYY-MM-DD format.")
      .optional(),
    sort: z
      .enum(["relevance", "date"])
      .describe("Result ordering: date (newest first, default) or relevance (ranks newest 150 candidates by keyword density).")
      .optional(),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe("Offset of the first of the meeting groups (0-based; default 0)."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_SEARCH_LIMIT)
      .default(DEFAULT_MCP_SEARCH_LIMIT)
      .describe(
        `Most meeting groups per page (default ${String(DEFAULT_MCP_SEARCH_LIMIT)}, at most ${String(MAX_SEARCH_LIMIT)}).`,
      ),
  })
  .strict();

const READ_PAGES_INPUT_SCHEMA = z
  .object({
    documentId: z
      .string()
      .describe("Document UUID returned by search_council_records."),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe("Offset of the first of the pages (0-based; default 0)."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE_LIMIT)
      .default(DEFAULT_PAGE_LIMIT)
      .describe(
        `Most pages per page (default ${String(DEFAULT_PAGE_LIMIT)}, at most ${String(MAX_PAGE_LIMIT)}).`,
      ),
  })
  .strict();

const CATALOG_INPUT_SCHEMA = z.object({}).strict();

export function isArchiveMcpUrl(rawUrl: string | undefined): boolean {
  return new URL(rawUrl ?? "/", "http://localhost").pathname === ARCHIVE_MCP_PATH;
}

function toUrlParams(entries: Readonly<Record<string, string | number | undefined>>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    params.set(key, String(value));
  }
  return params;
}

function encodeBoundedToolResult(payload: object, maxResponseBytes: number): CallToolResult {
  const text = JSON.stringify(payload);
  if (Buffer.byteLength(text, "utf8") > maxResponseBytes) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `response exceeds maximum allowed size (${String(maxResponseBytes)} bytes); narrow the query or reduce limit`,
        },
      ],
    };
  }
  return { content: [{ type: "text", text }] };
}

function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

function createArchiveMcpServer<Pool>(
  reads: PublicSearchReads<Pool>,
  options: Pick<ArchiveMcpOptions, "statementTimeoutMs" | "maxResponseBytes">,
): McpServer {
  const budgetMs = options.statementTimeoutMs ?? PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MCP_MAX_RESPONSE_BYTES;
  const server = new McpServer(ARCHIVE_MCP_SERVER_INFO, { maxToolInputElements: 32 });

  server.registerTool(
    "search_council_records",
    {
      title: "Search Council Records",
      description:
        "Search Orange County city council agendas, minutes, staff reports, transcripts, and attachments (2020-2026). Transcripts are automatic and can have mistakes, especially in names; the linked recording is the original.",
      inputSchema: SEARCH_INPUT_SCHEMA,
      annotations: { title: "Search Council Records", ...READ_ONLY_ANNOTATIONS },
    },
    async (args): Promise<CallToolResult> => {
      const parsed = decodePublicSearchParams(toUrlParams(args));
      if (!parsed.ok) return toolError(parsed.error);
      try {
        const outcome = await handlePublicSearch(
          reads,
          startPublicSearchDeadline(budgetMs),
          parsed.value,
        );
        return encodeBoundedToolResult(outcome.response, maxResponseBytes);
      } catch (err: unknown) {
        if (err instanceof PublicSearchTimeoutError) {
          return toolError(encodePublicSearchTimeout(err).message);
        }
        reads.log("Archive MCP search error:", formatErrorChain(err));
        return toolError("internal archive search error");
      }
    },
  );

  server.registerTool(
    "read_document_pages",
    {
      title: "Read Document Pages",
      description:
        "Read plain-text pages from one council archive document identified by its documentId.",
      inputSchema: READ_PAGES_INPUT_SCHEMA,
      annotations: { title: "Read Document Pages", ...READ_ONLY_ANNOTATIONS },
    },
    async (args): Promise<CallToolResult> => {
      const parsed = decodePublicDocumentPagesParams(
        args.documentId,
        toUrlParams({ offset: args.offset, limit: args.limit }),
      );
      if (!parsed.ok) return toolError(parsed.error);
      try {
        const response = await handlePublicDocumentPages(reads, parsed.value);
        return encodeBoundedToolResult(response, maxResponseBytes);
      } catch (err: unknown) {
        const message = formatErrorChain(err);
        if (message.includes("document not found")) {
          return toolError("document not found");
        }
        reads.log("Archive MCP document pages error:", message);
        return toolError("internal archive document read error");
      }
    },
  );

  server.registerTool(
    "list_council_catalog",
    {
      title: "List Council Catalog",
      description:
        "List all indexed Orange County city councils, bodies, document types, document counts, and meeting date ranges in the archive.",
      inputSchema: CATALOG_INPUT_SCHEMA,
      annotations: { title: "List Council Catalog", ...READ_ONLY_ANNOTATIONS },
    },
    async (): Promise<CallToolResult> => {
      try {
        const catalog = await handlePublicCatalog(reads);
        return encodeBoundedToolResult(catalog, maxResponseBytes);
      } catch (err: unknown) {
        reads.log("Archive MCP catalog error:", formatErrorChain(err));
        return toolError("internal archive catalog error");
      }
    },
  );

  return server;
}

export async function handleArchiveMcpRequest<Pool>(
  req: IncomingMessage,
  res: ServerResponse,
  reads: PublicSearchReads<Pool>,
  options: ArchiveMcpOptions = {},
): Promise<void> {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Protocol-Version");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Allow", "POST, OPTIONS");
    res.writeHead(405);
    res.end(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32000, message: "method not allowed" },
        id: null,
      }),
    );
    return;
  }

  const maxRequestBodySize = options.maxRequestBytes ?? DEFAULT_MCP_MAX_REQUEST_BYTES;
  const server = createArchiveMcpServer(reads, options);
  const transport = new StreamableHTTPServerTransport({
    enableJsonResponse: true,
    maxRequestBodySize,
  });

  await server.connect(transport);
  try {
    await transport.handleRequest(req, res);
  } finally {
    await transport.close();
    await server.close();
  }
}
