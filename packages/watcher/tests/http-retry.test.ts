import { afterEach, describe, expect, it } from "vitest";
import * as http from "http";
import * as net from "net";
import { closedPort } from "./_closed-port.js";

import {
  createDefaultLogIOHooks,
  createInFlightLimiter,
  HttpBodyReadError,
  HttpWallClockTimeoutError,
  isUndeliveredRequest,
  requireRecord,
  requireString,
  setLogIOHooks,
} from "@councilalerts/shared";

import {
  createInternalApiHttpClient,
  createWatcherHttpClient,
  isRetryableWatcherFailure,
  resetHttpTimeoutsForTesting,
  setHttpTimeoutsForTesting,
  setRetryDelayForTesting,
  WatcherHttpTimeoutError,
} from "../src/http.js";
import { initOutboundRateLimiter } from "../src/rate-limit.js";
import { setRateLimitIOHooks } from "../src/rate-limit-hooks.js";

const servers: net.Server[] = [];

const stderr: string[] = [];

afterEach(() => {
  resetHttpTimeoutsForTesting();
  setLogIOHooks(createDefaultLogIOHooks());
  stderr.length = 0;
  for (const s of servers.splice(0)) s.close();
});

function captureLog(): void {
  setLogIOHooks({
    ...createDefaultLogIOHooks(),
    writeStderr: (line: string) => {
      stderr.push(line);
    },
  });
}

function retryLines(): readonly string[] {
  return stderr
    .map((line) => requireString(requireRecord(JSON.parse(line), "log entry")["msg"], "log msg"))
    .filter((msg) => msg.includes("[http-retry]"));
}

async function listen(s: net.Server): Promise<string> {
  servers.push(s);
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const addr = s.address();
  if (addr === null || typeof addr === "string") throw new Error("server has no port");
  return `http://127.0.0.1:${String(addr.port)}`;
}

async function stalledUpstream(): Promise<string> {
  const stall = net.createServer((socket) => {
    socket.on("error", () => {});
  });
  return listen(stall);
}

async function resettingUpstream(): Promise<{ readonly base: string; readonly requests: () => number }> {
  let requests = 0;
  const reset = http.createServer((req) => {
    requests += 1;
    req.socket.destroy();
  });
  return { base: await listen(reset), requests: () => requests };
}

function fetchFailed(code: unknown): TypeError {
  return new TypeError("fetch failed", { cause: Object.assign(new Error("socket"), { code }) });
}

describe("isRetryableWatcherFailure", () => {
  it("accepts the watcher's header timeout and the wall-clock body timeout", () => {
    const timeout = new WatcherHttpTimeoutError("GET", "https://x/", 60_000, new DOMException("t", "TimeoutError"));
    expect(timeout.message).toBe("GET https://x/: timed out after 60000ms");
    expect(timeout.name).toBe("WatcherHttpTimeoutError");
    expect(isRetryableWatcherFailure(timeout)).toBe(true);
    expect(isRetryableWatcherFailure(new HttpWallClockTimeoutError("https://x/", "GET", 90_000))).toBe(true);
  });

  it("accepts a body read the watcher's timeout signal cut short, and refuses a body read failing otherwise", () => {
    const url = "https://cms9files.revize.com/agenda.pdf";
    const timedOut = new HttpBodyReadError(url, "GET", new DOMException("aborted", "TimeoutError"));
    expect(isRetryableWatcherFailure(timedOut)).toBe(true);
    expect(isRetryableWatcherFailure(new HttpBodyReadError(url, "GET", new DOMException("aborted", "AbortError")))).toBe(
      false,
    );
    expect(isRetryableWatcherFailure(new HttpBodyReadError(url, "GET", new Error("TimeoutError")))).toBe(false);
  });

  it("accepts a body read a named socket failure ended, and refuses one an unnamed code or no code ended", () => {
    const url = "https://webapi.legistar.com/v1/costamesa/matters/3105/texts/3355";
    const terminated = (code: unknown): TypeError =>
      new TypeError("terminated", { cause: Object.assign(new Error("read ECONNRESET"), { code }) });
    expect(isRetryableWatcherFailure(new HttpBodyReadError(url, "GET", terminated("ECONNRESET")))).toBe(true);
    expect(isRetryableWatcherFailure(new HttpBodyReadError(url, "GET", terminated("UND_ERR_SOCKET")))).toBe(true);
    expect(isRetryableWatcherFailure(new HttpBodyReadError(url, "GET", terminated("ENOTFOUND")))).toBe(false);
    expect(isRetryableWatcherFailure(new HttpBodyReadError(url, "GET", new TypeError("terminated")))).toBe(false);
  });

  it("accepts fetch failed for each socket code it names, the undelivered ones included", () => {
    for (const code of ["ECONNRESET", "ETIMEDOUT", "UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]) {
      expect(isRetryableWatcherFailure(fetchFailed(code))).toBe(true);
    }
  });

  it("refuses an unnamed code, an uncoded or non-string code, and a causeless TypeError", () => {
    expect(isRetryableWatcherFailure(fetchFailed("EPIPE"))).toBe(false);
    expect(isRetryableWatcherFailure(fetchFailed(undefined))).toBe(false);
    expect(isRetryableWatcherFailure(fetchFailed(104))).toBe(false);
    expect(isRetryableWatcherFailure(new TypeError("fetch failed"))).toBe(false);
    expect(isRetryableWatcherFailure(new TypeError("fetch failed", { cause: "ECONNRESET" }))).toBe(false);
    expect(isRetryableWatcherFailure(new Error("ECONNRESET"))).toBe(false);
  });
});

describe("@councilalerts/shared's isUndeliveredRequest, as the watcher's POST retry reads it", () => {
  it("never takes the watcher's own timeout for a request that was not sent", () => {
    expect(isUndeliveredRequest(new WatcherHttpTimeoutError("POST", "https://x/", 60_000, new DOMException("t", "TimeoutError")))).toBe(
      false,
    );
  });
});

describe("createInternalApiHttpClient — a deploy recreating the API", () => {
  it("delivers a POST once, after the connection was refused until the API listened", async () => {
    const port = await closedPort();
    let requests = 0;
    const api = http.createServer((req, res) => {
      requests += 1;
      req.resume();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{\"jobId\":\"j\"}");
    });

    setLogIOHooks({
      ...createDefaultLogIOHooks(),
      writeStderr: (line: string) => {
        stderr.push(line);
        if (line.includes("[http-retry]") && servers.length === 0) {
          servers.push(api);
          api.listen(port, "127.0.0.1");
        }
      },
    });
    setRetryDelayForTesting(50);
    const client = createInternalApiHttpClient(createInFlightLimiter(4));
    const response = await client.post(`http://127.0.0.1:${String(port)}/jobs`, { body: "{}" });
    expect([response.status, response.body, requests]).toEqual([200, "{\"jobId\":\"j\"}", 1]);
    const retried = retryLines();
    expect(retried.length).toBeGreaterThanOrEqual(1);
    expect(retried[0]?.startsWith(`warn [http-retry] POST http://127.0.0.1:${String(port)}/jobs: attempt 1/6 failed, retrying: fetch failed: connect ECONNREFUSED`)).toBe(true);
  });

  it("gives up after six attempts at an API that never listens and throws the last refusal", async () => {
    const port = await closedPort();
    setRetryDelayForTesting(1);
    captureLog();
    const client = createInternalApiHttpClient(createInFlightLimiter(4));
    await expect(client.get(`http://127.0.0.1:${String(port)}/jobs/j`)).rejects.toThrow("fetch failed");
    const retried = retryLines();
    expect(retried.every((line) => line.endsWith(`retrying: fetch failed: connect ECONNREFUSED 127.0.0.1:${String(port)}`))).toBe(true);
    expect(retried.map((line) => line.slice(0, line.indexOf(" failed")))).toEqual(
      [1, 2, 3, 4, 5].map((n) => `warn [http-retry] GET http://127.0.0.1:${String(port)}/jobs/j: attempt ${String(n)}/6`),
    );
  });
});

describe("createWatcherHttpClient — GET retry", () => {
  it("answers a GET whose first connection the upstream closes mid-request", async () => {
    let requests = 0;
    const flaky = http.createServer((req, res) => {
      requests += 1;
      if (requests === 1) {
        req.socket.destroy();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("agenda");
    });
    const base = await listen(flaky);
    setRetryDelayForTesting(1);
    const response = await createWatcherHttpClient().get(`${base}/AgendaViewer.php`);
    expect([response.status, response.body, requests]).toEqual([200, "agenda", 2]);
  });

  it("answers a GET whose first body the upstream cuts off after the headers", async () => {
    let requests = 0;
    const cutting = http.createServer((_req, res) => {
      requests += 1;
      if (requests === 1) {
        res.writeHead(200, { "Content-Type": "text/plain", "Content-Length": "1000" });
        res.write("partial", () => {
          res.socket?.destroy();
        });
        return;
      }
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("matter text");
    });
    const base = await listen(cutting);
    setRetryDelayForTesting(1);
    const response = await createWatcherHttpClient().get(`${base}/matters/3105/texts/3355`);
    expect([response.status, response.body, requests]).toEqual([200, "matter text", 2]);
  });

  it("answers a GET whose first answer the agency's gateway gives 502", async () => {
    let requests = 0;
    const gateway = http.createServer((_req, res) => {
      requests += 1;
      res.writeHead(requests === 1 ? 502 : 200, { "Content-Type": "text/html" });
      res.end(requests === 1 ? "Bad Gateway" : "meeting");
    });
    const base = await listen(gateway);
    setRetryDelayForTesting(1);
    captureLog();
    const response = await createWatcherHttpClient().get(`${base}/Portal/Meeting?meetingTemplateId=7551`);
    expect([response.status, response.body, requests]).toEqual([200, "meeting", 2]);
    expect(retryLines()).toEqual([
      `warn [http-retry] GET ${base}/Portal/Meeting?meetingTemplateId=7551: attempt 1/3 failed, retrying: answered HTTP 502`,
    ]);
  });

  it("returns the third gateway failure as received, and any other status at once", async () => {
    let requests = 0;
    const statuses = new Map([["/down", 504], ["/gone", 404]]);
    const upstream = http.createServer((req, res) => {
      requests += 1;
      res.writeHead(statuses.get(req.url ?? "") ?? 500);
      res.end();
    });
    const base = await listen(upstream);
    setRetryDelayForTesting(1);
    const client = createWatcherHttpClient();
    expect([(await client.get(`${base}/down`)).status, requests]).toEqual([504, 3]);
    expect([(await client.get(`${base}/gone`)).status, requests]).toEqual([404, 4]);
  });

  it("gives up after three attempts at a stalled upstream and throws the last timeout", async () => {
    const base = await stalledUpstream();
    setHttpTimeoutsForTesting(50, 50);
    setRetryDelayForTesting(1);
    captureLog();
    const failure = createWatcherHttpClient().get(`${base}/`);
    await expect(failure).rejects.toBeInstanceOf(WatcherHttpTimeoutError);
    await expect(failure).rejects.toThrow(`GET ${base}/: timed out after 50ms`);
    const retried = retryLines();
    expect(retried.length).toBe(2);
    for (const [index, line] of retried.entries()) {
      expect(line.startsWith(`warn [http-retry] GET ${base}/: attempt ${String(index + 1)}/3 failed, retrying: GET ${base}/: timed out after 50ms`)).toBe(true);
    }
  });

  it("never retries a POST on a failure that may have reached the server", async () => {
    const reset = await resettingUpstream();
    setRetryDelayForTesting(1);
    captureLog();
    await expect(createWatcherHttpClient().post(`${reset.base}/`, { body: "{}" })).rejects.toThrow("fetch failed");
    expect([reset.requests(), retryLines()]).toEqual([1, []]);
  });

  it("makes each retry attempt wait for and spend its own rate token", async () => {

    let requests = 0;
    const flaky = http.createServer((req, res) => {
      requests += 1;
      if (requests === 1) {
        req.socket.destroy();
        return;
      }
      res.end("ok");
    });
    const base = await listen(flaky);
    let now = 7_000_000;
    const sleeps: number[] = [];
    setRateLimitIOHooks({
      now: (): number => now,
      sleep: (ms: number): Promise<void> => {
        sleeps.push(ms);
        now += ms;
        return Promise.resolve();
      },
    });
    initOutboundRateLimiter({ defaultMaxPerMinute: 1, defaultBurstSize: 1 });
    setRetryDelayForTesting(1);
    expect((await createWatcherHttpClient().get(`${base}/`)).body).toBe("ok");
    expect([requests, sleeps]).toEqual([2, [60_000]]);
  });
});
