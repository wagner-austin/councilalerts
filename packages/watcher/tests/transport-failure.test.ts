import * as http from "node:http";

import { afterEach, describe, expect, it } from "vitest";

import { createRealHttpClient, fetchFailedCode, HttpBodyReadError, HttpWallClockTimeoutError } from "@councilalerts/shared";
import { isRetryableTransportFailure, RETRYABLE_SOCKET_CODES } from "../src/transport-failure.js";
import { closedPort } from "./_closed-port.js";

const servers: http.Server[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function upstream(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("upstream has no port");
  return `http://127.0.0.1:${String(address.port)}`;
}

async function failureOf(url: string, wallClockTimeoutMs: number = 30_000): Promise<unknown> {
  return createRealHttpClient({ wallClockTimeoutMs }).get(url).then(
    (): never => {
      throw new Error(`${url} answered`);
    },
    (err: unknown) => err,
  );
}

function coded(message: string, code: unknown): TypeError {
  return new TypeError(message, { cause: Object.assign(new Error("socket"), { code }) });
}

describe("isRetryableTransportFailure on the real client's failures", () => {
  it("accepts a connection the upstream drops after reading the request", async () => {
    const base = await upstream((req) => {
      req.socket.destroy();
    });
    const dropped = await failureOf(`${base}/agenda_publish.cfm`);
    expect(fetchFailedCode(dropped)).toBe("UND_ERR_SOCKET");
    expect(isRetryableTransportFailure(dropped)).toBe(true);
  });

  it("accepts a body the upstream cuts off after the headers", async () => {
    const base = await upstream((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain", "Content-Length": "1000" });
      res.write("partial", () => {
        res.socket?.destroy();
      });
    });
    const cut = await failureOf(`${base}/matters/3105/texts/3355`);
    expect(cut).toBeInstanceOf(HttpBodyReadError);
    expect(cut instanceof HttpBodyReadError ? fetchFailedCode(cut.cause) : undefined).toBe("UND_ERR_SOCKET");
    expect(isRetryableTransportFailure(cut)).toBe(true);
  });

  it("accepts a body that outlasts the wall clock", async () => {
    const base = await upstream((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.write("slow");
    });
    const slow = await failureOf(`${base}/agenda.pdf`, 200);
    expect(slow).toBeInstanceOf(HttpWallClockTimeoutError);
    expect(isRetryableTransportFailure(slow)).toBe(true);
  });

  it("accepts a refused connection, which proves nothing was sent", async () => {
    const refused = await failureOf(`http://127.0.0.1:${String(await closedPort())}/x`);
    expect(fetchFailedCode(refused)).toBe("ECONNREFUSED");
    expect(isRetryableTransportFailure(refused)).toBe(true);
  });
});

describe("isRetryableTransportFailure on each shape undici builds", () => {
  it("names exactly the four socket codes the workspace has observed", () => {
    expect([...RETRYABLE_SOCKET_CODES]).toEqual(["ECONNRESET", "ETIMEDOUT", "UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT"]);
  });

  it("accepts fetch failed for each named code and each undelivered one, and refuses any other", () => {
    for (const code of ["ECONNRESET", "ETIMEDOUT", "UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]) {
      expect([code, isRetryableTransportFailure(coded("fetch failed", code))]).toEqual([code, true]);
    }
    expect(isRetryableTransportFailure(coded("fetch failed", "EPIPE"))).toBe(false);
    expect(isRetryableTransportFailure(coded("fetch failed", 104))).toBe(false);
    expect(isRetryableTransportFailure(coded("fetch failed", undefined))).toBe(false);
    expect(isRetryableTransportFailure(new TypeError("fetch failed"))).toBe(false);
    expect(isRetryableTransportFailure(new TypeError("fetch failed", { cause: "ECONNRESET" }))).toBe(false);
    expect(isRetryableTransportFailure(new Error("ECONNRESET"))).toBe(false);
  });

  it("accepts a body read a named socket code or a timeout ended, and refuses one any other ended", () => {
    const url = "https://webapi.legistar.com/v1/costamesa/matters/3105/texts/3355";
    expect(isRetryableTransportFailure(new HttpBodyReadError(url, "GET", coded("terminated", "ECONNRESET")))).toBe(true);
    expect(isRetryableTransportFailure(new HttpBodyReadError(url, "GET", coded("terminated", "UND_ERR_SOCKET")))).toBe(true);
    expect(isRetryableTransportFailure(new HttpBodyReadError(url, "GET", new DOMException("aborted", "TimeoutError")))).toBe(true);

    expect(isRetryableTransportFailure(new HttpBodyReadError(url, "GET", coded("terminated", "ENOTFOUND")))).toBe(false);
    expect(isRetryableTransportFailure(new HttpBodyReadError(url, "GET", new DOMException("aborted", "AbortError")))).toBe(false);
    expect(isRetryableTransportFailure(new HttpBodyReadError(url, "GET", new Error("TimeoutError")))).toBe(false);
    expect(isRetryableTransportFailure(new HttpBodyReadError(url, "GET", new TypeError("terminated")))).toBe(false);
  });
});
