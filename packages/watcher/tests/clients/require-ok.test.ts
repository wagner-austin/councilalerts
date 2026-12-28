import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRealHttpClient, HttpStatusError, startStubServer } from "@councilalerts/shared";
import type { HttpResponse, StubServer } from "@councilalerts/shared";
import { requireOk } from "../../src/clients/require-ok.js";

describe("requireOk", () => {
  let stub: StubServer;

  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });

  async function answered(status: number): Promise<HttpResponse> {
    stub.setResponse({ status, body: `body of ${String(status)}`, contentType: "text/plain" });
    return await createRealHttpClient().get(`${stub.url}/page`);
  }

  it.each([200, 206, 299])("hands back the answer with status %i as it came", async (status) => {
    const response = await answered(status);
    expect(requireOk(response, "Portal fetch failed", "/page")).toBe(response);
  });

  it.each([300, 404, 413, 503])("refuses status %i, with the status and the portal's body beside the message", async (status) => {
    const response = await answered(status);
    let refused: unknown;
    try {
      requireOk(response, "Portal fetch failed", "folder 7");
    } catch (error: unknown) {
      refused = error;
    }
    if (!(refused instanceof HttpStatusError)) {
      throw new Error(`expected an HttpStatusError, got ${String(refused)}`);
    }
    expect([refused.message, refused.status, refused.body]).toEqual([
      `Portal fetch failed: HTTP ${String(status)} for folder 7`,
      status,
      `body of ${String(status)}`,
    ]);
  });
});
