import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resetHttpTimeoutsForTesting, setHttpTimeoutsForTesting } from "../src/http.js";
import { createOcrHttpClient, OCR_TIMEOUT_MS } from "../src/http-ocr.js";

const BODY = '{"kind": "end", "batches": 0}\n';

let server: Server;
let origin = "";
let requests = 0;
let headersAfterMs = 0;
let bodyAfterMs = 0;
let status = 200;

beforeEach(async () => {
  requests = 0;
  headersAfterMs = 0;
  bodyAfterMs = 0;
  status = 200;
  server = createServer((req: IncomingMessage, res: ServerResponse): void => {
    requests += 1;
    req.resume();
    setTimeout(() => {
      res.writeHead(status, { "content-type": "application/x-ndjson" });
      res.flushHeaders();
      setTimeout(() => {
        res.end(BODY);
      }, bodyAfterMs);
    }, headersAfterMs);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("server did not bind a TCP port");
  }
  origin = `http://127.0.0.1:${String(address.port)}`;
});

afterEach(async () => {
  resetHttpTimeoutsForTesting();
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((err) => {
      if (err === undefined) {
        resolve();
      } else {
        reject(err);
      }
    });
  });
});

function post(idleMs: number): ReturnType<ReturnType<typeof createOcrHttpClient>["post"]> {
  return createOcrHttpClient({ wallClockMs: 5_000, idleMs }).post(`${origin}/ocr/pdf/words?pages=0`, {
    body: new Uint8Array([37]),
  });
}

describe("createOcrHttpClient", () => {
  it("is held to fifteen minutes in production, idle and whole", () => {
    expect(OCR_TIMEOUT_MS).toBe(900_000);
  });

  it("waits for an answer past the watcher's own POST timeout", async () => {
    setHttpTimeoutsForTesting(50, 50, 50);
    headersAfterMs = 300;

    const response = await post(1_000);

    expect([response.status, response.body, requests]).toEqual([200, BODY, 1]);
  });

  it("reads a body that sends nothing for less than its idle limit", async () => {
    bodyAfterMs = 300;

    const response = await post(1_000);

    expect([response.status, response.body, requests]).toEqual([200, BODY, 1]);
  });

  it("gives up on a body that sends nothing past its idle limit", async () => {

    bodyAfterMs = 4_000;

    await expect(post(150)).rejects.toThrow(/reading the response body failed after its headers arrived/);
    expect(requests).toBe(1);
  });

  it("passes a refusal back after one request, with no retry", async () => {
    status = 503;

    const response = await post(1_000);

    expect([response.status, requests]).toEqual([503, 1]);
  });
});
