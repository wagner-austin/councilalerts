import { request as httpRequest } from "node:http";
import { describe, expect, it } from "vitest";
import { createArchiveReads } from "../src/reads-archive.js";
import type { ArchiveQueryClient, ArchiveQueryPool, ArchiveQueryResult } from "../src/reads-archive.js";
import {
  DEFAULT_ARCHIVE_HOST,
  DEFAULT_ARCHIVE_POOL_MAX,
  DEFAULT_ARCHIVE_PORT,
  installArchiveShutdown,
  parseArchiveServerConfig,
  requireBoundPort,
  runArchiveServerFromProcess,
  startArchiveServer,
  writeUnhandledArchiveError,
} from "../src/server.js";
import type { ArchiveProcessLike, ClosableArchivePool } from "../src/server.js";

function loopbackRequest(
  port: number,
  path: string, method = "GET",
): Promise<{ readonly status: number; readonly body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path, method },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function makeClosablePool(
  handler: (text: string) => Promise<ArchiveQueryResult>,
  onEnd: () => Promise<void>,
): ClosableArchivePool {
  const client: ArchiveQueryClient = {
    query: handler,
    release: () => undefined,
  };
  const pool: ArchiveQueryPool & { end(): Promise<void> } = {
    connect: async () => client,
    query: handler,
    end: onEnd,
  };
  return pool;
}

describe("parseArchiveServerConfig and requireBoundPort", () => {
  it("reads defaults, direct DSN, and secret-file DSN", () => {
    const direct = parseArchiveServerConfig({
      ARCHIVE_DATABASE_URL: "postgres://archive_reader@archive-pg:5432/archive",
      SITE_ORIGIN: "https://example.com",
    });
    expect(direct).toEqual({
      listen: { host: DEFAULT_ARCHIVE_HOST, port: DEFAULT_ARCHIVE_PORT },
      databaseUrl: "postgres://archive_reader@archive-pg:5432/archive",
      poolMax: DEFAULT_ARCHIVE_POOL_MAX,
      siteOrigin: "https://example.com",
    });

    const fromFile = parseArchiveServerConfig(
      {
        HOST: "127.0.0.1",
        PORT: "0",
        ARCHIVE_POOL_MAX: "4",
        ARCHIVE_DATABASE_URL_FILE: "/run/secrets/archive_dsn",
        SITE_ORIGIN: "https://archive.example.com",
      },
      (path) => {
        expect(path).toBe("/run/secrets/archive_dsn");
        return "postgres://archive_reader:pw@archive-pg:5432/archive\n";
      },
    );
    expect(fromFile).toEqual({
      listen: { host: "127.0.0.1", port: 0 },
      databaseUrl: "postgres://archive_reader:pw@archive-pg:5432/archive",
      poolMax: 4,
      siteOrigin: "https://archive.example.com",
    });
  });

  it("refuses missing SITE_ORIGIN, missing DSN, empty secret file, invalid PORT/ARCHIVE_POOL_MAX, and invalid bound address", () => {
    expect(() =>
      parseArchiveServerConfig({
        DATABASE_URL: "postgres://a/b",
      }),
    ).toThrow(/SITE_ORIGIN/);
    expect(() =>
      parseArchiveServerConfig({
        DATABASE_URL: "postgres://a/b",
        SITE_ORIGIN: "ftp://example.com",
      }),
    ).toThrow(/SITE_ORIGIN/);
    expect(() =>
      parseArchiveServerConfig({ SITE_ORIGIN: "https://example.com" }),
    ).toThrow(/Missing archive database DSN/);
    expect(() =>
      parseArchiveServerConfig(
        { DATABASE_URL_FILE: "/tmp/empty", SITE_ORIGIN: "https://example.com" },
        () => "   \n",
      ),
    ).toThrow(/is empty/);
    expect(() =>
      parseArchiveServerConfig({
        DATABASE_URL: "postgres://a/b",
        PORT: "abc",
        SITE_ORIGIN: "https://example.com",
      }),
    ).toThrow(/PORT must be an integer/);
    expect(() =>
      parseArchiveServerConfig({
        DATABASE_URL: "postgres://a/b",
        PORT: "70000",
        SITE_ORIGIN: "https://example.com",
      }),
    ).toThrow(/PORT must be an integer/);
    expect(() =>
      parseArchiveServerConfig({
        DATABASE_URL: "postgres://a/b",
        ARCHIVE_POOL_MAX: "0",
        SITE_ORIGIN: "https://example.com",
      }),
    ).toThrow(/ARCHIVE_POOL_MAX must be an integer/);

    expect(() => requireBoundPort(null)).toThrow(/unexpected address/);
    expect(() => requireBoundPort("/tmp/socket")).toThrow(/unexpected address/);
  });
});

describe("startArchiveServer, installArchiveShutdown, and runArchiveServerFromProcess", () => {
  it("serves real loopback requests and shuts down cleanly on SIGTERM", async () => {
    const listeners = new Map<NodeJS.Signals, () => void>();
    const exitCodes: number[] = [];
    const logs: string[] = [];
    let poolEnded = 0;
    let resolveExit: ((code: number) => void) | undefined;
    const exited = new Promise<number>((resolve) => {
      resolveExit = resolve;
    });

    const proc: ArchiveProcessLike = {
      env: {
        HOST: "127.0.0.1",
        PORT: "0",
        ARCHIVE_DATABASE_URL: "postgres://archive_reader@127.0.0.1:5432/archive",
        SITE_ORIGIN: "https://example.com",
      },
      on: (signal, listener) => {
        listeners.set(signal, listener);
      },
      exit: (code) => {
        exitCodes.push(code);
        resolveExit?.(code);
      },
    };

    const running = await runArchiveServerFromProcess(proc, {
      createPool: () =>
        makeClosablePool(
          async () => ({ rows: [] }),
          async () => {
            poolEnded += 1;
          },
        ),
            log: (...args) => logs.push(args.map(String).join(" ")),
    });

    const health = await loopbackRequest(running.port, "/healthz");
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body)).toEqual({ status: "ok" });

    const catalog = await loopbackRequest(running.port, "/public/catalog");
    expect(catalog.status).toBe(200);
    expect(JSON.parse(catalog.body)).toMatchObject({ documents: 0 });

    const missing = await loopbackRequest(running.port, "/public/telemetry");
    expect(missing.status).toBe(404);
    const trace = await loopbackRequest(running.port, "/public/search", "TRACE");
    expect(trace.status).toBe(405);

    const onTerm = listeners.get("SIGTERM");
    const onInt = listeners.get("SIGINT");
    expect(onTerm).toBeTypeOf("function");
    expect(onInt).toBeTypeOf("function");
    onTerm?.();
    onInt?.();
    await exited;

    expect(poolEnded).toBe(1);
    expect(exitCodes).toEqual([0]);
    expect(logs.some((line) => line.includes("archive-web listening on 127.0.0.1:"))).toBe(true);
  });

  it("constructs default pg.Pool, local embedder, and stdout logger in runArchiveServerFromProcess", async () => {
    const listeners = new Map<NodeJS.Signals, () => void>();
    const exitCodes: number[] = [];
    let resolveExit: ((code: number) => void) | undefined;
    const exited = new Promise<number>((resolve) => {
      resolveExit = resolve;
    });
    const proc: ArchiveProcessLike = {
      env: {
        HOST: "127.0.0.1",
        PORT: "0",
        DATABASE_URL: "postgres://archive_reader@127.0.0.1:5432/archive",
        SITE_ORIGIN: "https://example.com",
      },
      on: (signal, listener) => {
        listeners.set(signal, listener);
      },
      exit: (code) => {
        exitCodes.push(code);
        resolveExit?.(code);
      },
    };

    const running = await runArchiveServerFromProcess(proc);
    const health = await loopbackRequest(running.port, "/healthz");
    expect(health.status).toBe(200);

    listeners.get("SIGTERM")?.();
    await exited;
    expect(exitCodes).toEqual([0]);
  });

  it("exits 1 when shutdown encounters an error and answers 500 if a route handler rejects", async () => {
    const exitCodes: number[] = [];
    const shutdownLogs: string[] = [];
    const proc: ArchiveProcessLike = {
      env: {},
      on: () => undefined,
      exit: (code) => {
        exitCodes.push(code);
      },
    };

    const triggerError = installArchiveShutdown(
      proc,
      {
        port: 1,
        close: async () => {
          throw new Error("close failed");
        },
      },
      async () => undefined,
      (...args) => shutdownLogs.push(args.map(String).join(" ")),
    );
    await triggerError();
    expect(exitCodes).toEqual([1]);
    expect(shutdownLogs.some((line) => line.includes("close failed"))).toBe(true);

    const triggerStringError = installArchiveShutdown(
      proc,
      {
        port: 1,
        close: async () => undefined,
      },
      async () => {
        throw "pool close failed";
      },
      (...args) => shutdownLogs.push(args.map(String).join(" ")),
    );
    await triggerStringError();
    expect(exitCodes).toEqual([1, 1]);
    expect(shutdownLogs.some((line) => line.includes("pool close failed"))).toBe(true);

    let logCalls = 0;
    const pool = makeClosablePool(
      async () => {
        throw new Error("catalog error");
      },
      async () => undefined,
    );
    const reads = createArchiveReads(() => pool, () => {
        logCalls += 1;
        if (logCalls === 1) throw new Error("logger failed");
        if (logCalls === 3) throw "non-error logger failed";
      },
    );
    const server = await startArchiveServer(
      { host: "127.0.0.1", port: 0 },
      reads,
      { siteOrigin: "https://example.com" },
    );
    try {
      const resp1 = await loopbackRequest(server.port, "/public/catalog");
      expect(resp1.status).toBe(500);
      expect(JSON.parse(resp1.body)).toEqual({ error: "Internal server error" });

      const resp2 = await loopbackRequest(server.port, "/public/catalog");
      expect(resp2.status).toBe(500);
    } finally {
      await server.close();
    }

    await expect(server.close()).rejects.toThrow();

    const endedChunks: string[] = [];
    const fakeSentRes = {
      headersSent: true,
      setHeader: (): unknown => {
        throw new Error("should not set headers once sent");
      },
      writeHead: (): unknown => {
        throw new Error("should not writeHead once sent");
      },
      end: (chunk?: string): unknown => {
        if (chunk !== undefined) endedChunks.push(chunk);
        return fakeSentRes;
      },
    };
    const logged: string[][] = [];
    writeUnhandledArchiveError(
      "GET",
      "/public/search?q=SECRET_UNHANDLED_TERM",
      fakeSentRes,
      (...args) => logged.push([...args]),
      new Error("late"),
    );
    expect(endedChunks).toEqual([JSON.stringify({ error: "Internal server error" })]);
    expect(JSON.stringify(logged)).toContain("/public/search");
    expect(JSON.stringify(logged)).not.toContain("SECRET_UNHANDLED_TERM");
  });
});
