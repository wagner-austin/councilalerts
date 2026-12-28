import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as http from "http";

import { createWatcherHttpClient } from "../src/http.js";

const NODE_DEFAULT_MAX_HEADER_BYTES = 16_384;

const PADDING_NAME = "x-report-only-padding";

let port = 0;

const server = http.createServer((req, res) => {
  const match = /^\/headers\/(\d+)$/.exec(req.url ?? "");
  if (match === null) {
    res.writeHead(404);
    res.end();
    return;
  }
  const bytes = Number(match[1]);
  res.writeHead(200, { "Content-Type": "text/plain", [PADDING_NAME]: "a".repeat(bytes) });
  res.end("channel-page");
});

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        throw new Error("test server has no TCP address");
      }
      port = address.port;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

describe("the agency client's header limit", () => {
  it("reads an answer whose headers are the 18,231 bytes YouTube's channel page sent", async () => {
    const response = await createWatcherHttpClient().get(`http://127.0.0.1:${String(port)}/headers/18231`);

    expect(response.status).toBe(200);
    expect(response.body).toBe("channel-page");
    expect(response.headers[PADDING_NAME]).toHaveLength(18_231);
  });

  it("reads an answer one byte past Node's default limit", async () => {
    const bytes = NODE_DEFAULT_MAX_HEADER_BYTES + 1;
    const response = await createWatcherHttpClient().get(`http://127.0.0.1:${String(port)}/headers/${String(bytes)}`);

    expect(response.status).toBe(200);
    expect(response.headers[PADDING_NAME]).toHaveLength(bytes);
  });

  it("still refuses an answer whose headers pass its own bound", async () => {
    const failure: unknown = await createWatcherHttpClient()
      .get(`http://127.0.0.1:${String(port)}/headers/70000`)
      .then(
        () => null,
        (err: unknown) => err,
      );

    expect(failure).toBeInstanceOf(TypeError);
    expect(failure).toMatchObject({ message: "fetch failed", cause: { code: "UND_ERR_HEADERS_OVERFLOW" } });
  });
});
