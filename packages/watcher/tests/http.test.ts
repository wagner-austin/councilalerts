import { describe, it, expect, afterAll } from "vitest";
import * as http from "http";
import * as net from "net";

import {
  createWatcherHttpClient,
  resetHttpTimeoutsForTesting,
  setHttpTimeoutsForTesting,
  setRetryDelayForTesting,
  timeoutBoundFetch,
} from "../src/http.js";
import { initOutboundRateLimiter } from "../src/rate-limit.js";
import { setRateLimitIOHooks } from "../src/rate-limit-hooks.js";

function installSteppingClock(startMs: number): readonly number[] {
  let now = startMs;
  const sleeps: number[] = [];
  setRateLimitIOHooks({
    now: (): number => now,
    sleep: (ms: number): Promise<void> => {
      sleeps.push(ms);
      now += ms;
      return Promise.resolve();
    },
  });
  return sleeps;
}

let serverPort = 0;
const server = http.createServer((req, res) => {
  if (req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/plain",
      "Last-Modified": "Wed, 24 Apr 2026 00:00:00 GMT",
    });
    res.end("get-ok");
    return;
  }
  if (req.method === "POST") {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString();
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ received: body }));
    });
    return;
  }
  res.writeHead(405);
  res.end();
});

const serverReady = new Promise<void>((resolve) => {
  server.listen(0, "127.0.0.1", () => {
    const addr = server.address();
    if (addr !== null && typeof addr === "object") {
      serverPort = addr.port;
    }
    resolve();
  });
});

afterAll(() => {
  server.close();
});

describe("createWatcherHttpClient — GET", () => {
  it("returns status, body, and lower-cased headers from GET", async () => {
    await serverReady;
    const client = createWatcherHttpClient();
    const result = await client.get(
      `http://127.0.0.1:${String(serverPort)}/test`,
    );
    expect(result.status).toBe(200);
    expect(result.body).toBe("get-ok");
    expect(result.headers["last-modified"]).toBe(
      "Wed, 24 Apr 2026 00:00:00 GMT",
    );
  });
});

describe("createWatcherHttpClient — POST", () => {
  it("returns status and body from POST request", async () => {
    await serverReady;
    const client = createWatcherHttpClient();
    const result = await client.post(
      `http://127.0.0.1:${String(serverPort)}/test`,
      {
        headers: { "Content-Type": "application/json" },
        body: '{"hello":"world"}',
      },
    );
    expect(result.status).toBe(201);
    const parsed: unknown = JSON.parse(result.body);
    expect(parsed).toHaveProperty("received", '{"hello":"world"}');
  });
});

describe("createWatcherHttpClient — outbound rate limit", () => {
  it("does not throttle when no limiter is configured", async () => {
    await serverReady;

    const client = createWatcherHttpClient();
    const url = `http://127.0.0.1:${String(serverPort)}/test`;
    for (let i = 0; i < 10; i++) {
      const r = await client.get(url);
      expect(r.status).toBe(200);
    }
  });

  it("holds a GET past the burst until its origin host's token, then completes it", async () => {
    await serverReady;
    const sleeps = installSteppingClock(5_000_000);
    initOutboundRateLimiter({
      defaultMaxPerMinute: 6,
      defaultBurstSize: 2,
    });
    const client = createWatcherHttpClient();
    const url = `http://127.0.0.1:${String(serverPort)}/test`;
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await client.get(url)).status);
    }

    expect(statuses).toEqual([200, 200, 200, 200]);
    expect(sleeps).toEqual([10_000, 10_000]);
  });

  it("holds stream() on the same per-host bucket the get() path uses", async () => {

    await serverReady;
    const sleeps = installSteppingClock(7_000_000);
    initOutboundRateLimiter({
      defaultMaxPerMinute: 6,
      defaultBurstSize: 2,
    });
    const client = createWatcherHttpClient();
    const url = `http://127.0.0.1:${String(serverPort)}/test`;
    expect((await client.get(url)).status).toBe(200);
    expect((await client.get(url)).status).toBe(200);
    expect(sleeps).toEqual([]);
    const streamed = await client.stream(url);
    expect(streamed.status).toBe(200);
    expect(await new Response(streamed.body).text()).toBe("get-ok");
    expect(sleeps).toEqual([10_000]);
  });

  it("aborts a GET that the upstream never answers, naming URL + method + timeout in the error", async () => {

    const stall = net.createServer((socket) => {
      socket.on("error", () => {});
    });
    let stallPort = 0;
    await new Promise<void>((resolve) => {
      stall.listen(0, "127.0.0.1", () => {
        const addr = stall.address();
        if (addr !== null && typeof addr === "object") {
          stallPort = addr.port;
        }
        resolve();
      });
    });
    setHttpTimeoutsForTesting(50, 50);

    setRetryDelayForTesting(1);
    try {
      const client = createWatcherHttpClient();
      const url = `http://127.0.0.1:${String(stallPort)}/`;
      await expect(client.get(url)).rejects.toThrow(
        new RegExp(`GET ${url.replace(/[/.]/g, "\\$&")}: timed out after 50ms`),
      );
    } finally {
      resetHttpTimeoutsForTesting();
      stall.close();
    }
  });

  it("fires the wall-clock guard when headers arrive but the body never completes", async () => {

    const hang = net.createServer((socket) => {
      socket.on("error", () => {});
      socket.on("data", () => {
        const CRLF = "\r\n";
        socket.write(
          `HTTP/1.1 200 OK${CRLF}` +
            `Content-Type: text/html${CRLF}` +
            `Content-Length: 1000${CRLF}` +
            `${CRLF}` +
            `partial`,
        );
        // Never write the remaining 993 bytes; never FIN.
      });
    });
    let hangPort = 0;
    await new Promise<void>((resolve) => {
      hang.listen(0, "127.0.0.1", () => {
        const addr = hang.address();
        if (addr !== null && typeof addr === "object") {
          hangPort = addr.port;
        }
        resolve();
      });
    });

    setHttpTimeoutsForTesting(5_000, 5_000, 300);
    setRetryDelayForTesting(1);
    try {
      const client = createWatcherHttpClient();
      const url = `http://127.0.0.1:${String(hangPort)}/`;

      await expect(client.get(url)).rejects.toThrow(
        /wall-clock guard fired after 304ms/,
      );
    } finally {
      resetHttpTimeoutsForTesting();
      hang.close();
    }
  });

  it("reads a body that takes longer than the GET timeout within the time its declared size takes", async () => {

    const PART = 262_144;
    const trickle = net.createServer((socket) => {
      socket.on("error", () => {});
      socket.on("data", () => {
        socket.write(`HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: ${String(PART * 4)}\r\n\r\n`);
        let sent = 0;
        const timer = setInterval(() => {
          socket.write(Buffer.alloc(PART, 0x25));
          sent += 1;
          if (sent === 4) {
            clearInterval(timer);
            socket.end();
          }
        }, 150);
      });
    });
    let tricklePort = 0;
    await new Promise<void>((resolve) => {
      trickle.listen(0, "127.0.0.1", () => {
        const addr = trickle.address();
        if (addr !== null && typeof addr === "object") {
          tricklePort = addr.port;
        }
        resolve();
      });
    });
    setHttpTimeoutsForTesting(50, 50, 5_000);
    setRetryDelayForTesting(1);
    try {
      const client = createWatcherHttpClient();
      const response = await client.get(`http://127.0.0.1:${String(tricklePort)}/getfile/6439`);
      expect([response.status, response.bytes.length]).toEqual([200, PART * 4]);
    } finally {
      resetHttpTimeoutsForTesting();
      trickle.close();
    }
  });

  it("aborts a POST that the upstream never answers, naming URL + method + timeout in the error", async () => {
    const stall = net.createServer((socket) => {
      socket.on("error", () => {});
    });
    let stallPort = 0;
    await new Promise<void>((resolve) => {
      stall.listen(0, "127.0.0.1", () => {
        const addr = stall.address();
        if (addr !== null && typeof addr === "object") {
          stallPort = addr.port;
        }
        resolve();
      });
    });
    setHttpTimeoutsForTesting(50, 50);
    try {
      const client = createWatcherHttpClient();
      const url = `http://127.0.0.1:${String(stallPort)}/`;
      await expect(
        client.post(url, {
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      ).rejects.toThrow(
        new RegExp(`POST ${url.replace(/[/.]/g, "\\$&")}: timed out after 50ms`),
      );
    } finally {
      resetHttpTimeoutsForTesting();
      stall.close();
    }
  });

  it("rethrows non-timeout fetch errors verbatim (covers the abort-classifier passthrough)", async () => {

    setHttpTimeoutsForTesting(50, 50);
    try {
      const client = createWatcherHttpClient();

      await expect(client.get("http://127.0.0.1:1/")).rejects.toThrow(
        /fetch failed|ECONNREFUSED|connect/i,
      );
      await expect(
        client.post("http://127.0.0.1:1/", { headers: {}, body: "{}" }),
      ).rejects.toThrow(/fetch failed|ECONNREFUSED|connect/i);
    } finally {
      resetHttpTimeoutsForTesting();
    }
  });

  it("isolates throttle state per host (different ports = different hosts)", async () => {

    const sleeps = installSteppingClock(6_000_000);
    initOutboundRateLimiter({
      defaultMaxPerMinute: 6,
      defaultBurstSize: 1,
    });
    let secondPort = 0;
    const second = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("second");
    });
    await new Promise<void>((resolve) => {
      second.listen(0, "127.0.0.1", () => {
        const addr = second.address();
        if (addr !== null && typeof addr === "object") {
          secondPort = addr.port;
        }
        resolve();
      });
    });
    await serverReady;
    try {
      const client = createWatcherHttpClient();
      const url1 = `http://127.0.0.1:${String(serverPort)}/test`;
      const url2 = `http://127.0.0.1:${String(secondPort)}/`;

      expect((await client.get(url1)).status).toBe(200);
      expect((await client.get(url2)).status).toBe(200);
      expect(sleeps).toEqual([]);

      expect((await client.get(url1)).body).toBe("get-ok");
      expect((await client.get(url2)).body).toBe("second");
      expect(sleeps).toEqual([10_000]);
    } finally {
      second.close();
    }
  });
});

describe("timeoutBoundFetch — URL-extraction branches", () => {
  it("string URL: the wrapped TimeoutError includes the raw URL string verbatim", async () => {

    const stall = net.createServer((sock) => {
      void sock;
    });
    let stallPort = 0;
    await new Promise<void>((resolve) => {
      stall.listen(0, "127.0.0.1", () => {
        const addr = stall.address();
        if (addr !== null && typeof addr === "object") {
          stallPort = addr.port;
        }
        resolve();
      });
    });
    setHttpTimeoutsForTesting(50, 50);
    try {
      const url = `http://127.0.0.1:${String(stallPort)}/string-url`;
      await expect(timeoutBoundFetch(url)).rejects.toThrow(
        new RegExp(`GET ${url.replace(/[/.]/g, "\\$&")}: timed out after 50ms`),
      );
    } finally {
      resetHttpTimeoutsForTesting();
      stall.close();
    }
  });

  it("URL instance: URL.toString() lands in the error message", async () => {
    const stall = net.createServer((sock) => {
      void sock;
    });
    let stallPort = 0;
    await new Promise<void>((resolve) => {
      stall.listen(0, "127.0.0.1", () => {
        const addr = stall.address();
        if (addr !== null && typeof addr === "object") {
          stallPort = addr.port;
        }
        resolve();
      });
    });
    setHttpTimeoutsForTesting(50, 50);
    try {
      const url = new URL(`http://127.0.0.1:${String(stallPort)}/url-instance`);
      await expect(timeoutBoundFetch(url)).rejects.toThrow(
        new RegExp(`GET ${url.toString().replace(/[/.]/g, "\\$&")}: timed out after 50ms`),
      );
    } finally {
      resetHttpTimeoutsForTesting();
      stall.close();
    }
  });

  it("Request instance: the Request's url is what lands in the error message", async () => {
    const stall = net.createServer((sock) => {
      void sock;
    });
    let stallPort = 0;
    await new Promise<void>((resolve) => {
      stall.listen(0, "127.0.0.1", () => {
        const addr = stall.address();
        if (addr !== null && typeof addr === "object") {
          stallPort = addr.port;
        }
        resolve();
      });
    });
    setHttpTimeoutsForTesting(50, 50);
    try {
      const url = `http://127.0.0.1:${String(stallPort)}/request-instance`;
      const req = new Request(url);
      await expect(timeoutBoundFetch(req)).rejects.toThrow(
        new RegExp(`GET ${url.replace(/[/.]/g, "\\$&")}: timed out after 50ms`),
      );
    } finally {
      resetHttpTimeoutsForTesting();
      stall.close();
    }
  });

  it("init omitted: method defaults to GET (covers the ``?? \"GET\"`` branch)", async () => {
    const stall = net.createServer((sock) => {
      void sock;
    });
    let stallPort = 0;
    await new Promise<void>((resolve) => {
      stall.listen(0, "127.0.0.1", () => {
        const addr = stall.address();
        if (addr !== null && typeof addr === "object") {
          stallPort = addr.port;
        }
        resolve();
      });
    });
    setHttpTimeoutsForTesting(50, 50);
    try {
      const url = `http://127.0.0.1:${String(stallPort)}/no-init`;

      await expect(timeoutBoundFetch(url)).rejects.toThrow(
        /GET .*: timed out after 50ms/,
      );
    } finally {
      resetHttpTimeoutsForTesting();
      stall.close();
    }
  });
});
