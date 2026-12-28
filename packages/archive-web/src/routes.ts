import type { IncomingMessage } from "node:http";
import {
  PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS,
  PUBLIC_SEARCH_TIMEOUT_STATUS,
  PublicSearchTimeoutError,
  _emitSearchTimeoutLog,
  decodePublicDocumentPagesParams,
  decodePublicSearchParams,
  encodePublicSearchTimeout,
  formatErrorChain,
  handlePublicCatalog,
  handlePublicDocumentPages,
  handlePublicSearch,
  renderSearchResultsHtml,
  renderSearchTimeoutHtml,
  startPublicSearchDeadline,
} from "@councilalerts/public-search-core";
import type { PublicSearchReads } from "@councilalerts/public-search-core";

export const ARCHIVE_GET_CACHE_CONTROL = "public, max-age=300";

export const ARCHIVE_NO_STORE_CACHE_CONTROL = "no-store";

export type ArchiveHttpRequest = Pick<IncomingMessage, "method" | "url">;

export interface ArchiveHttpResponse {
  setHeader(name: string, value: number | string | readonly string[]): unknown;
  writeHead(statusCode: number): unknown;
  end(chunk?: string): unknown;
}

export interface ArchiveRouteOptions {
  readonly statementTimeoutMs?: number;
  readonly siteOrigin: string;
}

function setPublicCorsHeaders(res: ArchiveHttpResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(
  res: ArchiveHttpResponse,
  status: number,
  body: Readonly<Record<string, unknown>> | object,
  cacheControl: string,
): void {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", cacheControl);
  res.writeHead(status);
  res.end(JSON.stringify(body));
}

function matchDocumentPagesPath(pathname: string): string | undefined {
  const match = /^\/public\/documents\/([^/]+)\/pages$/.exec(pathname);
  return match?.[1];
}

function checkPublicGetMethod(
  req: ArchiveHttpRequest,
  res: ArchiveHttpResponse,
): "proceed" | "handled" {
  setPublicCorsHeaders(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return "handled";
  }
  if (req.method !== "GET") {
    sendJson(res, 405, { error: "method not allowed" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
    return "handled";
  }
  return "proceed";
}

async function serveSearch<Pool>(
  req: ArchiveHttpRequest,
  res: ArchiveHttpResponse,
  url: URL,
  reads: PublicSearchReads<Pool>,
  budgetMs: number,
  siteOrigin: string,
  asHtml: boolean,
): Promise<void> {
  if (checkPublicGetMethod(req, res) === "handled") return;
  const parseResult = decodePublicSearchParams(url.searchParams);
  if (!parseResult.ok) {
    sendJson(res, 400, { error: parseResult.error }, ARCHIVE_NO_STORE_CACHE_CONTROL);
    return;
  }

  const startedAt = Date.now();
  try {
    const outcome = await handlePublicSearch(
      reads,
      startPublicSearchDeadline(budgetMs),
      parseResult.value,
    );
    res.setHeader(
      "Server-Timing",
      `embed;dur=${String(outcome.embedMs)}, sql;dur=${String(outcome.sqlMs)}, total;dur=${String(outcome.latencyMs)}`,
    );
    if (asHtml) {
      const html = renderSearchResultsHtml(parseResult.value.query, outcome.response, siteOrigin);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.writeHead(200);
      res.end(html);
      return;
    }
    sendJson(res, 200, outcome.response, ARCHIVE_GET_CACHE_CONTROL);
  } catch (err: unknown) {
    if (err instanceof PublicSearchTimeoutError) {
      _emitSearchTimeoutLog(reads, {
        latencyMs: Date.now() - startedAt,
        budgetMs: err.budgetMs,
        query: parseResult.value.query,
      });
      if (asHtml) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
        res.writeHead(PUBLIC_SEARCH_TIMEOUT_STATUS);
        res.end(renderSearchTimeoutHtml(parseResult.value.query, err, siteOrigin));
        return;
      }
      sendJson(
        res,
        PUBLIC_SEARCH_TIMEOUT_STATUS,
        encodePublicSearchTimeout(err),
        ARCHIVE_NO_STORE_CACHE_CONTROL,
      );
      return;
    }
    reads.log(
      asHtml ? "Archive search HTML error:" : "Archive search error:",
      formatErrorChain(err),
    );
    sendJson(res, 500, { error: "Internal server error" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
  }
}

async function serveCatalog<Pool>(
  req: ArchiveHttpRequest,
  res: ArchiveHttpResponse,
  reads: PublicSearchReads<Pool>,
): Promise<void> {
  if (checkPublicGetMethod(req, res) === "handled") return;
  try {
    const catalog = await handlePublicCatalog(reads);
    sendJson(res, 200, catalog, ARCHIVE_GET_CACHE_CONTROL);
  } catch (err: unknown) {
    reads.log("Archive catalog error:", formatErrorChain(err));
    sendJson(res, 500, { error: "Internal server error" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
  }
}

async function serveDocumentPages<Pool>(
  req: ArchiveHttpRequest,
  res: ArchiveHttpResponse,
  docId: string,
  url: URL,
  reads: PublicSearchReads<Pool>,
): Promise<void> {
  if (checkPublicGetMethod(req, res) === "handled") return;
  const parseResult = decodePublicDocumentPagesParams(docId, url.searchParams);
  if (!parseResult.ok) {
    sendJson(res, 400, { error: parseResult.error }, ARCHIVE_NO_STORE_CACHE_CONTROL);
    return;
  }
  try {
    const response = await handlePublicDocumentPages(reads, parseResult.value);
    res.setHeader("Content-Type", "application/json");
    res.writeHead(200);
    res.end(JSON.stringify(response));
  } catch (err: unknown) {
    const message = formatErrorChain(err);
    if (message.includes("document not found")) {
      sendJson(res, 404, { error: "document not found" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
      return;
    }
    reads.log("Archive document pages error:", message);
    sendJson(res, 500, { error: "Internal server error" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
  }
}

export async function handleArchiveRequest<Pool>(
  req: ArchiveHttpRequest,
  res: ArchiveHttpResponse,
  reads: PublicSearchReads<Pool>,
  options: ArchiveRouteOptions,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const budgetMs = options.statementTimeoutMs ?? PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS;

  if (url.pathname === "/healthz") {
    if (req.method !== "GET") {
      sendJson(res, 405, { error: "method not allowed" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
      return;
    }
    sendJson(res, 200, { status: "ok" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
    return;
  }

  if (url.pathname === "/public/search") {
    await serveSearch(req, res, url, reads, budgetMs, options.siteOrigin, false);
    return;
  }

  if (url.pathname === "/public/search.html") {
    await serveSearch(req, res, url, reads, budgetMs, options.siteOrigin, true);
    return;
  }

  if (url.pathname === "/public/catalog") {
    await serveCatalog(req, res, reads);
    return;
  }

  const docId = matchDocumentPagesPath(url.pathname);
  if (docId !== undefined) {
    await serveDocumentPages(req, res, docId, url, reads);
    return;
  }

  sendJson(res, 404, { error: "not found" }, ARCHIVE_NO_STORE_CACHE_CONTROL);
}
