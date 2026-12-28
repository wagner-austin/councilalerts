import {
  describe,
  expect,
  it,
} from "vitest";
import {
  createRealExtractClient,
} from "../../../src/clients/doc-extract-client.js";
import { createRealHttpClient } from "@councilalerts/shared";
import { HttpStatusError } from "@councilalerts/shared";
import {
  SAMPLE_TENANT_ID,
  stub,
} from "./_harness.js";

import { installDocExtractFixture } from "./_harness.js";
import { decodeExtractQueuePositionResponse } from "../../../src/clients/doc-extract-queue-position.js";

installDocExtractFixture();

describe("decodeExtractQueuePositionResponse", () => {
  it("decodes a queued job's position", () => {
    expect(decodeExtractQueuePositionResponse({ job_id: "j", queue_position: 7 })).toEqual({
      jobId: "j",
      queuePosition: 7,
    });
  });

  it("decodes a job that is no longer queued as null", () => {
    expect(decodeExtractQueuePositionResponse({ job_id: "j", queue_position: null })).toEqual({
      jobId: "j",
      queuePosition: null,
    });
  });

  it("rejects a missing job_id", () => {
    expect(() => decodeExtractQueuePositionResponse({ queue_position: 1 })).toThrow("job_id");
  });

  it("rejects a queue_position that is not a number", () => {
    expect(() =>
      decodeExtractQueuePositionResponse({ job_id: "j", queue_position: "7" }),
    ).toThrow("queue_position");
  });

  it("rejects an answer with no queue_position key", () => {
    expect(() => decodeExtractQueuePositionResponse({ job_id: "j" })).toThrow("queue_position");
  });
});

describe("createRealExtractClient.getQueuePosition (real HTTP)", () => {
  it("asks the queue_position route with tenant_id and x-api-key, and decodes the answer", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ job_id: "uuid/with slash", queue_position: 12 }),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "key-abc", createRealHttpClient());
    const result = await client.getQueuePosition({
      jobId: "uuid/with slash",
      tenantId: SAMPLE_TENANT_ID,
    });
    expect(result).toEqual({ jobId: "uuid/with slash", queuePosition: 12 });
    expect(stub.recorded).toHaveLength(1);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    expect(recorded.method).toBe("GET");
    const url = new URL(stub.url + recorded.path);
    expect(url.pathname).toBe("/jobs/uuid%2Fwith%20slash/queue_position");
    expect(url.searchParams.get("tenant_id")).toBe(SAMPLE_TENANT_ID);
    expect(recorded.headers["x-api-key"]).toBe("key-abc");
  });

  it("returns undefined on 404", async () => {
    stub.setResponse({
      status: 404,
      body: '{"error":"Job not found: ghost"}',
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    expect(
      await client.getQueuePosition({ jobId: "ghost", tenantId: SAMPLE_TENANT_ID }),
    ).toBeUndefined();
  });

  it("throws HttpStatusError naming the route on any other status", async () => {
    stub.setResponse({
      status: 503,
      body: "service down",
      contentType: "text/plain",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const rejection = await client
      .getQueuePosition({ jobId: "real", tenantId: SAMPLE_TENANT_ID })
      .then(
        (): unknown => {
          throw new Error("expected rejection");
        },
        (reason: unknown): unknown => reason,
      );
    if (!(rejection instanceof HttpStatusError)) {
      throw new Error("expected HttpStatusError");
    }
    expect(rejection.status).toBe(503);
    expect(rejection.body).toBe("service down");
    expect(rejection.message).toBe(
      "doc-extract-api GET /jobs/real/queue_position failed (503): service down",
    );
  });

  it("throws when a 200 body is not a JSON object", async () => {
    stub.setResponse({
      status: 200,
      body: "[]",
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await expect(
      client.getQueuePosition({ jobId: "real", tenantId: SAMPLE_TENANT_ID }),
    ).rejects.toThrow("doc-extract-api GET /jobs/real/queue_position returned non-object response");
  });
});
