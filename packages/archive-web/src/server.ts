import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Pool } from "pg";
import { requireSiteOrigin } from "@councilalerts/shared";
import { formatErrorChain } from "@councilalerts/public-search-core";
import type { PublicSearchReads } from "@councilalerts/public-search-core";
import { createArchiveEmbedQuery } from "./embed.js";
import {
  handleArchiveMcpRequest,
  isArchiveMcpUrl,
} from "./mcp.js";
import type { ArchiveMcpOptions } from "./mcp.js";
import { createArchiveReads } from "./reads-archive.js";
import type { ArchiveQueryPool } from "./reads-archive.js";
import { handleArchiveRequest } from "./routes.js";
import type { ArchiveHttpResponse, ArchiveRouteOptions } from "./routes.js";

export const DEFAULT_ARCHIVE_HOST = "0.0.0.0";

export const DEFAULT_ARCHIVE_PORT = 8000;

export const DEFAULT_ARCHIVE_POOL_MAX = 10;

export interface ArchiveListenAddress {
  readonly host: string;
  readonly port: number;
}

export interface ArchiveServerConfig {
  readonly listen: ArchiveListenAddress;
  readonly databaseUrl: string;
  readonly poolMax: number;
  readonly siteOrigin: string;
}

export interface RunningArchiveServer {
  readonly port: number;
  readonly close: () => Promise<void>;
}

export interface ArchiveProcessLike {
  readonly env: Readonly<Record<string, string | undefined>>;
  on(signal: NodeJS.Signals, listener: () => void): unknown;
  exit(code: number): unknown;
}

export type ReadTextFileFn = (path: string, encoding: "utf8") => string;

export interface ClosableArchivePool extends ArchiveQueryPool {
  end(): Promise<void>;
}

export interface ArchiveServerOptions extends ArchiveRouteOptions {
  readonly mcp?: ArchiveMcpOptions;
}

export interface ArchiveRuntimeFactories {
  readonly createPool?: (config: ArchiveServerConfig) => ClosableArchivePool;
  readonly createEmbedQuery?: (
    env: Readonly<Record<string, string | undefined>>,
  ) => (text: string) => Promise<string | undefined>;
  readonly readFile?: ReadTextFileFn;
  readonly log?: (...args: readonly unknown[]) => void;
  readonly routeOptions?: ArchiveServerOptions;
}

function parseBoundedInt(
  raw: string | undefined,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  if (!/^\d+$/u.test(raw.trim())) {
    throw new Error(`${name} must be an integer between ${String(min)} and ${String(max)}, got ${raw}`);
  }
  const value = Number.parseInt(raw.trim(), 10);
  if (value < min || value > max) {
    throw new Error(`${name} must be an integer between ${String(min)} and ${String(max)}, got ${raw}`);
  }
  return value;
}

function resolveDatabaseUrl(
  env: Readonly<Record<string, string | undefined>>,
  readFile: ReadTextFileFn,
): string {
  const direct = (env["ARCHIVE_DATABASE_URL"] ?? env["DATABASE_URL"] ?? "").trim();
  if (direct !== "") return direct;
  const filePath = (
    env["ARCHIVE_DATABASE_URL_FILE"] ??
    env["DATABASE_URL_FILE"] ??
    ""
  ).trim();
  if (filePath !== "") {
    const fromFile = readFile(filePath, "utf8").trim();
    if (fromFile === "") {
      throw new Error(`Archive database URL file ${filePath} is empty`);
    }
    return fromFile;
  }
  throw new Error(
    "Missing archive database DSN: set ARCHIVE_DATABASE_URL, DATABASE_URL, " +
      "ARCHIVE_DATABASE_URL_FILE, or DATABASE_URL_FILE",
  );
}

export function parseArchiveServerConfig(
  env: Readonly<Record<string, string | undefined>>,
  readFile: ReadTextFileFn = readFileSync,
): ArchiveServerConfig {
  const hostRaw = (env["HOST"] ?? "").trim();
  const host = hostRaw === "" ? DEFAULT_ARCHIVE_HOST : hostRaw;
  const port = parseBoundedInt(env["PORT"], "PORT", DEFAULT_ARCHIVE_PORT, 0, 65535);
  const poolMax = parseBoundedInt(
    env["ARCHIVE_POOL_MAX"],
    "ARCHIVE_POOL_MAX",
    DEFAULT_ARCHIVE_POOL_MAX,
    1,
    100,
  );
  const databaseUrl = resolveDatabaseUrl(env, readFile);
  const siteOrigin = requireSiteOrigin(env);
  return { listen: { host, port }, databaseUrl, poolMax, siteOrigin };
}

export function requireBoundPort(address: ReturnType<ReturnType<typeof createServer>["address"]>): number {
  if (address === null || typeof address === "string") {
    throw new Error(`Archive server bound to unexpected address: ${String(address)}`);
  }
  return address.port;
}

export interface UnhandledErrorResponse extends ArchiveHttpResponse {
  readonly headersSent: boolean;
}

export function writeUnhandledArchiveError(
  method: string | undefined,
  url: string | undefined,
  res: UnhandledErrorResponse,
  log: (...args: readonly string[]) => void,
  error: unknown,
): void {
  log(
    `Unhandled archive request error for ${String(method)} ${String(url)}:`,
    formatErrorChain(error),
  );
  if (!res.headersSent) {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.writeHead(500);
  }
  res.end(JSON.stringify({ error: "Internal server error" }));
}

export async function startArchiveServer<TPool>(
  listen: ArchiveListenAddress,
  reads: PublicSearchReads<TPool>,
  options: ArchiveServerOptions,
): Promise<RunningArchiveServer> {
  const mcpOptions: ArchiveMcpOptions = {
    ...options.mcp,
    ...(options.statementTimeoutMs !== undefined
      ? { statementTimeoutMs: options.statementTimeoutMs }
      : {}),
  };
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const handled = isArchiveMcpUrl(req.url)
      ? handleArchiveMcpRequest(req, res, reads, mcpOptions)
      : handleArchiveRequest(req, res, reads, options);
    void handled.catch((error: unknown) => {
      writeUnhandledArchiveError(req.method, req.url, res, reads.log, error);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(listen.port, listen.host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  return Object.freeze({
    port: requireBoundPort(server.address()),
    close: async (): Promise<void> => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error === undefined ? resolve() : reject(error)));
      });
    },
  });
}

export function installArchiveShutdown(
  proc: ArchiveProcessLike,
  server: RunningArchiveServer,
  closePool: () => Promise<void>,
  log: (...args: readonly unknown[]) => void,
): () => Promise<void> {
  let closing: Promise<void> | null = null;
  const shutdown = (signal: NodeJS.Signals): Promise<void> => {
    if (closing !== null) return closing;
    closing = (async (): Promise<void> => {
      log(`archive-web received ${signal}; shutting down`);
      try {
        await server.close();
        await closePool();
        proc.exit(0);
      } catch (err: unknown) {
        log(
          "archive-web shutdown error:",
          formatErrorChain(err),
        );
        proc.exit(1);
      }
    })();
    return closing;
  };
  proc.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  proc.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  return (): Promise<void> => shutdown("SIGTERM");
}

export async function runArchiveServerFromProcess(
  proc: ArchiveProcessLike,
  factories: ArchiveRuntimeFactories = {},
): Promise<RunningArchiveServer> {
  const log =
    factories.log ??
    ((...args: readonly unknown[]): void => {
      process.stdout.write(`${args.map(String).join(" ")}\n`);
    });
  const config = parseArchiveServerConfig(proc.env, factories.readFile);
  const pool: ClosableArchivePool =
    factories.createPool !== undefined
      ? factories.createPool(config)
      : new Pool({ connectionString: config.databaseUrl, max: config.poolMax });
  const embedQuery =
    factories.createEmbedQuery !== undefined
      ? factories.createEmbedQuery(proc.env)
      : createArchiveEmbedQuery(proc.env);
  const reads = createArchiveReads(() => pool, embedQuery, log);
  const running = await startArchiveServer(
    config.listen,
    reads,
    {
      ...factories.routeOptions,
      siteOrigin: factories.routeOptions?.siteOrigin ?? config.siteOrigin,
    },
  );
  installArchiveShutdown(proc, running, () => pool.end(), log);
  log(`archive-web listening on ${config.listen.host}:${String(running.port)}`);
  return running;
}
