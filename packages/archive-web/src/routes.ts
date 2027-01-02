import { Hono } from "hono";
import type { Context } from "hono";
import { cors } from "hono/cors";
import { methodNotAllowed } from "hono/method-not-allowed";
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

export interface ArchiveRouteOptions {
  readonly statementTimeoutMs?: number;
  readonly siteOrigin: string;
}

export function createArchiveApp<Pool>(
  reads: PublicSearchReads<Pool>,
  options: ArchiveRouteOptions,
): Hono {
  const budgetMs = options.statementTimeoutMs ?? PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS;
  const app = new Hono();

  app.use(
    "/public/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "OPTIONS"],
      allowHeaders: ["Content-Type"],
    }),
  );

  app.use(
    methodNotAllowed({
      app,
      onMethodNotAllowed: (c, methods) => {
        c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
        c.header("Allow", methods.join(", "));
        return c.json({ error: "method not allowed" }, 405);
      },
    }),
  );

  app.onError((err, c) => {
    reads.log(
      `Unhandled archive request error for ${c.req.method} ${c.req.path}:`,
      formatErrorChain(err),
    );
    c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
    return c.json({ error: "Internal server error" }, 500);
  });

  app.get("/healthz", (c) => {
    c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
    return c.json({ status: "ok" }, 200);
  });

  const serveSearch = (asHtml: boolean) => async (c: Context) => {
    const parsed = decodePublicSearchParams(new URL(c.req.url).searchParams);
    if (!parsed.ok) {
      c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
      return c.json({ error: parsed.error }, 400);
    }
    const startedAt = Date.now();
    try {
      const outcome = await handlePublicSearch(
        reads,
        startPublicSearchDeadline(budgetMs),
        parsed.value,
      );
      c.header(
        "Server-Timing",
        `sql;dur=${String(outcome.sqlMs)}, total;dur=${String(outcome.latencyMs)}`,
      );
      if (asHtml) {
        return c.body(
          renderSearchResultsHtml(parsed.value.query, outcome.response, options.siteOrigin),
          200,
          { "Content-Type": "text/html; charset=utf-8" },
        );
      }
      c.header("Cache-Control", ARCHIVE_GET_CACHE_CONTROL);
      return c.json(outcome.response, 200);
    } catch (err: unknown) {
      if (err instanceof PublicSearchTimeoutError) {
        _emitSearchTimeoutLog(reads, {
          latencyMs: Date.now() - startedAt,
          budgetMs: err.budgetMs,
          query: parsed.value.query,
        });
        c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
        if (asHtml) {
          return c.body(
            renderSearchTimeoutHtml(parsed.value.query, err, options.siteOrigin),
            PUBLIC_SEARCH_TIMEOUT_STATUS as 503,
            { "Content-Type": "text/html; charset=utf-8" },
          );
        }
        return c.json(encodePublicSearchTimeout(err), PUBLIC_SEARCH_TIMEOUT_STATUS as 503);
      }
      reads.log(
        asHtml ? "Archive search HTML error:" : "Archive search error:",
        formatErrorChain(err),
      );
      c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
      return c.json({ error: "Internal server error" }, 500);
    }
  };

  app.get("/public/search", serveSearch(false));
  app.get("/public/search.html", serveSearch(true));

  app.get("/public/catalog", async (c) => {
    try {
      const catalog = await handlePublicCatalog(reads);
      c.header("Cache-Control", ARCHIVE_GET_CACHE_CONTROL);
      return c.json(catalog, 200);
    } catch (err: unknown) {
      reads.log("Archive catalog error:", formatErrorChain(err));
      c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
      return c.json({ error: "Internal server error" }, 500);
    }
  });

  app.get("/public/documents/:docId/pages", async (c) => {
    const parsed = decodePublicDocumentPagesParams(
      c.req.param("docId"),
      new URL(c.req.url).searchParams,
    );
    if (!parsed.ok) {
      c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
      return c.json({ error: parsed.error }, 400);
    }
    try {
      return c.json(await handlePublicDocumentPages(reads, parsed.value), 200);
    } catch (err: unknown) {
      const message = formatErrorChain(err);
      c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
      if (message.includes("document not found")) {
        return c.json({ error: "document not found" }, 404);
      }
      reads.log("Archive document pages error:", message);
      return c.json({ error: "Internal server error" }, 500);
    }
  });

  app.notFound((c) => {
    c.header("Cache-Control", ARCHIVE_NO_STORE_CACHE_CONTROL);
    return c.json({ error: "not found" }, 404);
  });

  return app;
}
