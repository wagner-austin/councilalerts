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
  HAPPY_BODY,
  SAMPLE_TENANT_ID,
  stub,
} from "./_harness.js";

import { installDocExtractFixture } from "./_harness.js";
import { CategorySlug } from "@councilalerts/shared";
import { IngestibleFormatSlug } from "@councilalerts/shared";

installDocExtractFixture();

describe("createRealExtractClient.submitJob (real HTTP)", () => {
  it("composes the URL with every search param + sends x-api-key", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "key-abc", createRealHttpClient());
    await client.submitJob({
      title: "My Title",
      fileKey: "tenant/x.pdf",
      category: CategorySlug.IrvineCouncilAttachment,
      format: IngestibleFormatSlug.Pdf,
      source: "https://upstream",
      tenantId: SAMPLE_TENANT_ID,
      metadata: {},
      watcherRunId: null,
      priority: 0,
    });
    expect(stub.recorded).toHaveLength(1);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    const url = new URL(stub.url + recorded.path);
    expect(url.pathname).toBe("/jobs");
    expect(url.searchParams.get("title")).toBe("My Title");
    expect(url.searchParams.get("file_key")).toBe("tenant/x.pdf");
    expect(url.searchParams.get("category")).toBe("irvine.council.attachment");
    expect(url.searchParams.get("format")).toBe("pdf");
    expect(url.searchParams.get("source")).toBe("https://upstream");
    expect(url.searchParams.get("tenant_id")).toBe(SAMPLE_TENANT_ID);
    expect(url.searchParams.get("tenant_email")).toBe(null);
    expect(recorded.method).toBe("POST");
    expect(recorded.headers["x-api-key"]).toBe("key-abc");
  });

  it("returns the decoded response on 200", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(COMPLETED_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const result = await client.submitJob({
      title: "T",
      fileKey: "f",
      category: CategorySlug.IrvineCouncilStaffReport,
      format: IngestibleFormatSlug.Pdf,
      source: "s",
      tenantId: SAMPLE_TENANT_ID,
      metadata: {},
      watcherRunId: null,
      priority: 0,
    });
    expect(result.documentId).toBe("doc-uuid-x");
    expect(result.status).toBe("completed");
  });

  it("throws HttpStatusError with status + body when the API returns non-200", async () => {
    stub.setResponse({
      status: 422,
      body: "missing field",
      contentType: "text/plain",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const rejection = await client
      .submitJob({
        title: "T",
        fileKey: "f",
        category: CategorySlug.IrvineCouncilStaffReport,
        format: IngestibleFormatSlug.Pdf,
        source: "s",
        tenantId: SAMPLE_TENANT_ID,
        metadata: {},
        watcherRunId: null,
        priority: 0,
      })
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
    expect(rejection.body).toBe("missing field");
    expect(rejection.message).toBe(
      "doc-extract-api POST /jobs failed (422): missing field",
    );
  });

  it("throws when 200 body is not a JSON object", async () => {
    stub.setResponse({
      status: 200,
      body: "[1,2,3]",
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await expect(
      client.submitJob({
        title: "T",
        fileKey: "f",
        category: CategorySlug.IrvineCouncilStaffReport,
        format: IngestibleFormatSlug.Pdf,
        source: "s",
        tenantId: SAMPLE_TENANT_ID,
        metadata: {},
        watcherRunId: null,
        priority: 0,
      }),
    ).rejects.toThrow("non-object response");
  });

  it("sends an empty x-api-key header when apiKey is empty (uniform shape)", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "", createRealHttpClient());
    await client.submitJob({
      title: "T",
      fileKey: "f",
      category: CategorySlug.IrvineCouncilStaffReport,
      format: IngestibleFormatSlug.Pdf,
      source: "s",
      tenantId: SAMPLE_TENANT_ID,
      metadata: {},
      watcherRunId: null,
      priority: 0,
    });
    expect(stub.recorded[0]?.headers["x-api-key"]).toBe("");
  });

  it("sets watcher_run_id search param when watcherRunId is non-null", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await client.submitJob({
      title: "T",
      fileKey: "f",
      category: CategorySlug.IrvineCouncilStaffReport,
      format: IngestibleFormatSlug.Pdf,
      source: "s",
      tenantId: SAMPLE_TENANT_ID,
      metadata: {},
      watcherRunId: 42,
      priority: 0,
    });
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(url.searchParams.get("watcher_run_id")).toBe("42");
  });

  it("omits watcher_run_id search param when watcherRunId is null", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await client.submitJob({
      title: "T",
      fileKey: "f",
      category: CategorySlug.IrvineCouncilStaffReport,
      format: IngestibleFormatSlug.Pdf,
      source: "s",
      tenantId: SAMPLE_TENANT_ID,
      metadata: {},
      watcherRunId: null,
      priority: 0,
    });
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(url.searchParams.get("watcher_run_id")).toBe(null);
  });
});

describe("createRealExtractClient.submitJobFromUrl (real HTTP)", () => {
  it("composes the URL with download_url + every search param", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "key", createRealHttpClient());
    await client.submitJobFromUrl({
      title: "Agenda 2026-04-29",
      downloadUrl: "https://granicus.example/doc.pdf",
      category: CategorySlug.IrvineCouncilAttachment,
      tenantId: SAMPLE_TENANT_ID,
      source: "https://granicus.example/agenda",
      metadata: {},
      watcherRunId: null,
      priority: 0,
    });
    expect(stub.recorded).toHaveLength(1);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    const url = new URL(stub.url + recorded.path);
    expect(url.pathname).toBe("/jobs/from_url");
    expect(url.searchParams.get("title")).toBe("Agenda 2026-04-29");
    expect(url.searchParams.get("download_url")).toBe(
      "https://granicus.example/doc.pdf",
    );
    expect(url.searchParams.get("category")).toBe("irvine.council.attachment");
    expect(url.searchParams.get("tenant_id")).toBe(SAMPLE_TENANT_ID);
    expect(url.searchParams.get("tenant_email")).toBe(null);
    expect(url.searchParams.get("source")).toBe(
      "https://granicus.example/agenda",
    );
    expect(recorded.method).toBe("POST");
  });

  it("returns the decoded response on 200", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const result = await client.submitJobFromUrl({
      title: "T",
      downloadUrl: "u",
      category: CategorySlug.IrvineCouncilStaffReport,
      tenantId: SAMPLE_TENANT_ID,
      source: "s",
      metadata: {},
      watcherRunId: null,
      priority: 0,
    });
    expect(result.jobId).toBe("job-uuid-1");
  });

  it("throws HttpStatusError on non-200 (500 — transient class)", async () => {
    stub.setResponse({
      status: 500,
      body: "boom",
      contentType: "text/plain",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const rejection = await client
      .submitJobFromUrl({
        title: "T",
        downloadUrl: "u",
        category: CategorySlug.IrvineCouncilStaffReport,
        tenantId: SAMPLE_TENANT_ID,
        source: "s",
        metadata: {},
        watcherRunId: null,
        priority: 0,
      })
      .then(
        (): unknown => {
          throw new Error("expected rejection");
        },
        (reason: unknown): unknown => reason,
      );
    if (!(rejection instanceof HttpStatusError)) {
      throw new Error("expected HttpStatusError");
    }
    expect(rejection.status).toBe(500);
    expect(rejection.body).toBe("boom");
    expect(rejection.message).toBe(
      "doc-extract-api POST /jobs/from_url failed (500): boom",
    );
  });

  it("throws HttpStatusError on 400 (terminal-class Unsupported Content-Type)", async () => {
    stub.setResponse({
      status: 400,
      body: `{"error":"Unsupported Content-Type 'text/html' for 'https://upstream/x.pdf'","type":"ValueError"}`,
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const rejection = await client
      .submitJobFromUrl({
        title: "T",
        downloadUrl: "u",
        category: CategorySlug.IrvineCouncilStaffReport,
        tenantId: SAMPLE_TENANT_ID,
        source: "s",
        metadata: {},
        watcherRunId: null,
        priority: 0,
      })
      .then(
        (): unknown => {
          throw new Error("expected rejection");
        },
        (reason: unknown): unknown => reason,
      );
    if (!(rejection instanceof HttpStatusError)) {
      throw new Error("expected HttpStatusError");
    }
    expect(rejection.status).toBe(400);
    expect(rejection.body).toBe(
      `{"error":"Unsupported Content-Type 'text/html' for 'https://upstream/x.pdf'","type":"ValueError"}`,
    );
  });

  it("throws when 200 body is not a JSON object", async () => {
    stub.setResponse({
      status: 200,
      body: '"hello"',
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await expect(
      client.submitJobFromUrl({
        title: "T",
        downloadUrl: "u",
        category: CategorySlug.IrvineCouncilStaffReport,
        tenantId: SAMPLE_TENANT_ID,
        source: "s",
        metadata: {},
        watcherRunId: null,
        priority: 0,
      }),
    ).rejects.toThrow("non-object response");
  });

  it("sets watcher_run_id search param when watcherRunId is non-null", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await client.submitJobFromUrl({
      title: "T",
      downloadUrl: "u",
      category: CategorySlug.IrvineCouncilStaffReport,
      tenantId: SAMPLE_TENANT_ID,
      source: "s",
      metadata: {},
      watcherRunId: 7,
      priority: 0,
    });
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(url.searchParams.get("watcher_run_id")).toBe("7");
  });

  it("omits watcher_run_id search param when watcherRunId is null", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    await client.submitJobFromUrl({
      title: "T",
      downloadUrl: "u",
      category: CategorySlug.IrvineCouncilStaffReport,
      tenantId: SAMPLE_TENANT_ID,
      source: "s",
      metadata: {},
      watcherRunId: null,
      priority: 0,
    });
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(url.searchParams.get("watcher_run_id")).toBe(null);
  });

  it("sends a page span as page_first and page_last, and neither for a whole file", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const whole = {
      title: "6B - Accounts Payable Register",
      downloadUrl: "https://www.stantonca.gov/packet.pdf",
      category: CategorySlug.IrvineCouncilStaffReport,
      tenantId: SAMPLE_TENANT_ID,
      source: "",
      metadata: {},
      watcherRunId: null,
      priority: 0,
    };
    await client.submitJobFromUrl({ ...whole, pages: { first: 9, last: 11 } });
    await client.submitJobFromUrl(whole);
    const spanned = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(spanned.searchParams.get("page_first")).toBe("9");
    expect(spanned.searchParams.get("page_last")).toBe("11");
    const plain = new URL(stub.url + (stub.recorded[1]?.path ?? ""));
    expect(plain.searchParams.has("page_first")).toBe(false);
    expect(plain.searchParams.has("page_last")).toBe(false);
  });
});

