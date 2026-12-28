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
  COMPLETED_BODY,
  SAMPLE_TENANT_ID,
  stub,
} from "./_harness.js";

import { installDocExtractFixture } from "./_harness.js";

installDocExtractFixture();

describe("createRealExtractClient.getJobStatus (real HTTP)", () => {
  it("URL-encodes the job id, sends tenant_id + x-api-key", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(COMPLETED_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "key-abc", createRealHttpClient());
    await client.getJobStatus({
      jobId: "uuid/with slash",
      tenantId: SAMPLE_TENANT_ID,
    });
    expect(stub.recorded).toHaveLength(1);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    const url = new URL(stub.url + recorded.path);
    expect(url.pathname).toBe("/jobs/uuid%2Fwith%20slash");
    expect(url.searchParams.get("tenant_id")).toBe(SAMPLE_TENANT_ID);
    expect(url.searchParams.get("tenant_email")).toBe(null);
    expect(recorded.headers["x-api-key"]).toBe("key-abc");
  });

  it("returns undefined on 404 (RLS-hidden or genuinely missing — terminal class)", async () => {
    stub.setResponse({
      status: 404,
      body: '{"error":"missing"}',
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const result = await client.getJobStatus({
      jobId: "ghost",
      tenantId: SAMPLE_TENANT_ID,
    });
    expect(result).toBeUndefined();
  });

  it("returns the decoded response on 200", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(COMPLETED_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const result = await client.getJobStatus({
      jobId: "real",
      tenantId: SAMPLE_TENANT_ID,
    });
    expect(result?.status).toBe("completed");
    expect(result?.documentId).toBe("doc-uuid-x");
  });

  it("throws HttpStatusError on 503 (transient class)", async () => {
    stub.setResponse({
      status: 503,
      body: "service down",
      contentType: "text/plain",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const rejection = await client
      .getJobStatus({ jobId: "real", tenantId: SAMPLE_TENANT_ID })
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
      "doc-extract-api GET /jobs/real failed (503): service down",
    );
  });

  it("throws HttpStatusError on 422 (terminal class — missing tenant_id)", async () => {

    stub.setResponse({
      status: 422,
      body: `{"detail":[{"type":"missing","loc":["query","tenant_id"],"msg":"Field required","input":null}]}`,
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const rejection = await client
      .getJobStatus({ jobId: "real", tenantId: SAMPLE_TENANT_ID })
      .then(
        (): unknown => {
          throw new Error("expected rejection");
        },
        (reason: unknown): unknown => reason,
      );
    if (!(rejection instanceof HttpStatusError)) {
      throw new Error("expected HttpStatusError");
    }
    expect(rejection.status).toBe(422);
  });

  it("throws when 200 body is not a JSON object", async () => {
    stub.setResponse({
      status: 200,
      body: "null",
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await expect(
      client.getJobStatus({ jobId: "real", tenantId: SAMPLE_TENANT_ID }),
    ).rejects.toThrow("non-object response");
  });
});

describe("createRealExtractClient (constructed shape)", () => {
  it("returns a client exposing the documented Protocol methods", () => {

    const client = createRealExtractClient(
      "http://x:8000",
      "",
      createRealHttpClient(),
    );
    expect(Object.keys(client).sort()).toEqual([
      "fetchWafFile", "getJobStatus", "getQueuePosition", "submitJob", "submitJobFromUrl",
    ]);
  });
});
