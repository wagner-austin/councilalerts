import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createRealTranscriberClient,
  decodeTranscriptionJobResponse,
  type SubmitTranscriptionJobParams,
} from "../../src/clients/transcriber-client.js";
import { OPEN_DOWNLOAD_ACCESS } from "../../src/parsers/download-access.js";
import { MeetingType } from "../../src/parsers/meeting/meeting-type.js";
import { createRealHttpClient } from "@councilalerts/shared";
import { HttpStatusError } from "@councilalerts/shared";
import { type PlatformKey, PlatformKeyType } from "@councilalerts/shared";
import { startStubServer, type StubServer } from "@councilalerts/shared";

const HAPPY_BODY = Object.freeze({
  job_id: "00000000-0000-0000-0000-000000000001",
  tenant_id: "00000000-0000-0000-0000-000000000aaa",
  status: "queued",
  title: "City Council 2026-04-29",
  source: "https://granicus.example/clip.mp4",

  meeting_id: 42,
  language: "en",
  duration_seconds: 0,
  seconds_done: 0,
  transcript_id: null,
  error: "",
  created_at: "2026-05-13T12:00:00.000000+00:00",
  started_at: null,
  completed_at: null,
  visible_at: "2026-05-13T12:00:00.000000+00:00",
  worker_id: null,
  watcher_run_id: null,
  is_new: true,
  attempt_count: 0,
});

const COMPLETED_BODY = Object.freeze({
  ...HAPPY_BODY,
  status: "completed",
  duration_seconds: 5400,
  seconds_done: 5400,
  transcript_id: "00000000-0000-0000-0000-000000000bbb",
  started_at: "2026-05-13T12:01:00.000000+00:00",
  completed_at: "2026-05-13T12:30:00.000000+00:00",
  worker_id: "transcriber-worker-1",
  attempt_count: 1,
});

const SAMPLE_TENANT_ID = "00000000-0000-0000-00ca-000000000001";

const SAMPLE_PLATFORM_KEYS: readonly PlatformKey[] = Object.freeze([
  { keyType: PlatformKeyType.GranicusClipId, keyValue: "5234" },
]);

const SUBMIT_PARAMS: SubmitTranscriptionJobParams = Object.freeze({
  tenantId: SAMPLE_TENANT_ID,
  jurisdiction: "irvine",
  bodySlug: "council",
  audioUrl: "https://granicus.example/clip.mp4",
  title: "Irvine Council 2026-04-29",
  date: "2026-04-29",
  meetingType: MeetingType.Regular,
  watcherRunId: null,
  platformKeys: SAMPLE_PLATFORM_KEYS,
  priority: 0,
  videoPassword: "",
  access: OPEN_DOWNLOAD_ACCESS,
});

describe("decodeTranscriptionJobResponse", () => {
  it("decodes every field on a valid response", () => {
    const decoded = decodeTranscriptionJobResponse(HAPPY_BODY);
    expect(decoded).toEqual({
      jobId: "00000000-0000-0000-0000-000000000001",
      tenantId: "00000000-0000-0000-0000-000000000aaa",
      status: "queued",
      title: "City Council 2026-04-29",
      source: "https://granicus.example/clip.mp4",
      meetingId: 42,
      language: "en",
      durationSeconds: 0,
      secondsDone: 0,
      transcriptId: null,
      error: "",
      createdAt: "2026-05-13T12:00:00.000000+00:00",
      startedAt: null,
      completedAt: null,
      visibleAt: "2026-05-13T12:00:00.000000+00:00",
      workerId: null,
      watcherRunId: null,
      isNew: true,
      attemptCount: 0,
    });
  });

  it("decodes a completed-job body with every nullable field populated", () => {
    const decoded = decodeTranscriptionJobResponse(COMPLETED_BODY);
    expect(decoded.status).toBe("completed");
    expect(decoded.transcriptId).toBe("00000000-0000-0000-0000-000000000bbb");
    expect(decoded.startedAt).toBe("2026-05-13T12:01:00.000000+00:00");
    expect(decoded.completedAt).toBe("2026-05-13T12:30:00.000000+00:00");
    expect(decoded.workerId).toBe("transcriber-worker-1");
    expect(decoded.attemptCount).toBe(1);
  });

  it("treats missing error as empty string", () => {
    const body: Record<string, unknown> = { ...HAPPY_BODY };
    delete body["error"];
    expect(decodeTranscriptionJobResponse(body).error).toBe("");
  });

  it("decodes every TranscribeJobStatus value (canonical + 'completed_empty')", () => {

    for (const s of [
      "queued",
      "processing",
      "completed",
      "failed",
      "completed_empty",
    ]) {
      const decoded = decodeTranscriptionJobResponse({
        ...HAPPY_BODY,
        status: s,
      });
      expect(decoded.status).toBe(s);
    }
  });

  it("throws on a status outside the TranscribeJobStatus set", () => {
    expect(() =>
      decodeTranscriptionJobResponse({ ...HAPPY_BODY, status: "weird" }),
    ).toThrow(
      'TranscriptionJob.status must be one of "queued", "processing", "completed", "failed", "completed_empty", "completed_no_audio", "failed_unfetchable", got "weird"',
    );
  });

  it("throws on missing required string field (tenant_id)", () => {
    const body: Record<string, unknown> = { ...HAPPY_BODY };
    delete body["tenant_id"];
    expect(() => decodeTranscriptionJobResponse(body)).toThrow(/tenant_id/);
  });

  it("throws on missing required string field (title)", () => {
    const body: Record<string, unknown> = { ...HAPPY_BODY };
    delete body["title"];
    expect(() => decodeTranscriptionJobResponse(body)).toThrow(/title/);
  });

  it("throws on missing required number field (meeting_id)", () => {
    const body: Record<string, unknown> = { ...HAPPY_BODY };
    delete body["meeting_id"];
    expect(() => decodeTranscriptionJobResponse(body)).toThrow(/meeting_id/);
  });

  it("throws on a non-numeric duration_seconds", () => {
    expect(() =>
      decodeTranscriptionJobResponse({
        ...HAPPY_BODY,
        duration_seconds: "5400",
      }),
    ).toThrow(/duration_seconds/);
  });

  it("throws on a non-numeric attempt_count", () => {
    expect(() =>
      decodeTranscriptionJobResponse({ ...HAPPY_BODY, attempt_count: "0" }),
    ).toThrow(/attempt_count/);
  });

  it("decodes a non-null worker_id on the started transition", () => {
    const decoded = decodeTranscriptionJobResponse({
      ...HAPPY_BODY,
      worker_id: "worker-abc",
    });
    expect(decoded.workerId).toBe("worker-abc");
  });

  it("decodes a non-null watcher_run_id when supplied", () => {
    const decoded = decodeTranscriptionJobResponse({
      ...HAPPY_BODY,
      watcher_run_id: 99,
    });
    expect(decoded.watcherRunId).toBe(99);
  });

  it("decodes a non-null is_new when supplied", () => {
    const decoded = decodeTranscriptionJobResponse({
      ...HAPPY_BODY,
      is_new: false,
    });
    expect(decoded.isNew).toBe(false);
  });

  it("throws when a nullable string field carries a number", () => {
    expect(() =>
      decodeTranscriptionJobResponse({
        ...HAPPY_BODY,
        transcript_id: 42,
      }),
    // Message changed when this client stopped hand-rolling its
    // nullable decoder and moved onto requireOptionalString. Accept /
    // reject behaviour is identical; the shared helper additionally
    // names the type it received.
    ).toThrow(/transcript_id must be a string, got number/);
  });

  it("throws when a nullable number field carries a string", () => {
    expect(() =>
      decodeTranscriptionJobResponse({
        ...HAPPY_BODY,
        watcher_run_id: "42",
      }),
    ).toThrow(/watcher_run_id must be a number, got string/);
  });

  it("throws when a nullable boolean field carries a string", () => {
    expect(() =>
      decodeTranscriptionJobResponse({
        ...HAPPY_BODY,
        is_new: "true",
      }),
    ).toThrow(/is_new must be a boolean or null/);
  });

  it("treats a missing nullable field as null", () => {

    const body: Record<string, unknown> = { ...HAPPY_BODY };
    delete body["transcript_id"];
    delete body["worker_id"];
    delete body["watcher_run_id"];
    delete body["is_new"];
    const decoded = decodeTranscriptionJobResponse(body);
    expect(decoded.transcriptId).toBeNull();
    expect(decoded.workerId).toBeNull();
    expect(decoded.watcherRunId).toBeNull();
    expect(decoded.isNew).toBeNull();
  });
});

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

describe("createRealTranscriberClient.submitJob (real HTTP)", () => {
  it("composes the URL with every search param + sends x-api-key", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "key-abc", createRealHttpClient());
    await client.submitJob(SUBMIT_PARAMS);
    expect(stub.recorded).toHaveLength(1);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    const url = new URL(stub.url + recorded.path);
    expect(url.pathname).toBe("/jobs");
    expect(url.searchParams.get("tenant_id")).toBe(SAMPLE_TENANT_ID);
    expect(url.searchParams.get("jurisdiction")).toBe("irvine");
    expect(url.searchParams.get("body_slug")).toBe("council");
    expect(url.searchParams.get("audio_url")).toBe(
      "https://granicus.example/clip.mp4",
    );
    expect(url.searchParams.get("title")).toBe("Irvine Council 2026-04-29");
    expect(url.searchParams.get("name")).toBe(null);
    expect(url.searchParams.get("date")).toBe("2026-04-29");
    expect(url.searchParams.get("tenant_email")).toBe(null);
    expect(url.searchParams.get("source_clip_id")).toBe(null);
    expect(url.searchParams.get("event_id")).toBe(null);
    expect(JSON.parse(url.searchParams.get("platform_keys") ?? "")).toEqual([
      { key_type: "granicus_clip_id", key_value: "5234" },
    ]);
    expect(recorded.method).toBe("POST");
    expect(recorded.headers["x-api-key"]).toBe("key-abc");
  });

  it("returns the decoded response on 200", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(COMPLETED_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    const result = await client.submitJob(SUBMIT_PARAMS);
    expect(result.meetingId).toBe(42);
    expect(result.status).toBe("completed");
    expect(result.title).toBe("City Council 2026-04-29");
  });

  it("throws HttpStatusError with status + body when the API returns non-200", async () => {
    stub.setResponse({
      status: 422,
      body: "missing field body_slug",
      contentType: "text/plain",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    const rejection = await client.submitJob(SUBMIT_PARAMS).then(
      (): unknown => {
        throw new Error("expected rejection");
      },
      (reason: unknown): unknown => reason,
    );
    if (!(rejection instanceof HttpStatusError)) {
      throw new Error("expected HttpStatusError");
    }
    expect(rejection.status).toBe(422);
    expect(rejection.body).toBe("missing field body_slug");
    expect(rejection.message).toBe(
      "transcriber-api POST /jobs failed (422): missing field body_slug",
    );
  });

  it("throws HttpStatusError on 422 — pre-fix `missing title` shape", async () => {

    stub.setResponse({
      status: 422,
      body: `{"detail":[{"type":"missing","loc":["query","title"],"msg":"Field required","input":null}]}`,
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    const rejection = await client.submitJob(SUBMIT_PARAMS).then(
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
      body: "[1,2,3]",
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    await expect(client.submitJob(SUBMIT_PARAMS)).rejects.toThrow(
      "non-object response",
    );
  });

  it("sends an empty x-api-key header when apiKey is empty", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "", createRealHttpClient());
    await client.submitJob(SUBMIT_PARAMS);
    expect(stub.recorded[0]?.headers["x-api-key"]).toBe("");
  });

  it("sets watcher_run_id search param when watcherRunId is non-null", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    await client.submitJob({ ...SUBMIT_PARAMS, watcherRunId: 99 });
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(url.searchParams.get("watcher_run_id")).toBe("99");
  });

  it("sends the sitting it is given as meeting_type", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    await client.submitJob({ ...SUBMIT_PARAMS, meetingType: MeetingType.Special });
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(url.searchParams.get("meeting_type")).toBe("special");
  });

  it("omits watcher_run_id search param when watcherRunId is null", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    await client.submitJob(SUBMIT_PARAMS);
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(url.searchParams.get("watcher_run_id")).toBe(null);
  });

  it("serialises multiple platform keys as JSON in the query param", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    const twoKeys: readonly PlatformKey[] = Object.freeze([
      { keyType: PlatformKeyType.GranicusClipId, keyValue: "5234" },
      { keyType: PlatformKeyType.GranicusEventId, keyValue: "2815" },
    ]);
    await client.submitJob({
      ...SUBMIT_PARAMS,
      platformKeys: twoKeys,
    });
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(JSON.parse(url.searchParams.get("platform_keys") ?? "")).toEqual([
      { key_type: "granicus_clip_id", key_value: "5234" },
      { key_type: "granicus_event_id", key_value: "2815" },
    ]);
  });

  it("serialises a single-element platformKeys array", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(HAPPY_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    await client.submitJob(SUBMIT_PARAMS);
    const url = new URL(stub.url + (stub.recorded[0]?.path ?? ""));
    expect(JSON.parse(url.searchParams.get("platform_keys") ?? "")).toEqual([
      { key_type: "granicus_clip_id", key_value: "5234" },
    ]);
  });
});

describe("createRealTranscriberClient.getJobStatus (real HTTP)", () => {
  it("URL-encodes the job id, sends tenant_id + x-api-key", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(COMPLETED_BODY),
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "key-abc", createRealHttpClient());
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

  it("returns undefined on 404 (RLS-hidden or genuinely missing — terminal)", async () => {
    stub.setResponse({
      status: 404,
      body: '{"error":"missing"}',
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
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
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    const result = await client.getJobStatus({
      jobId: "real",
      tenantId: SAMPLE_TENANT_ID,
    });
    expect(result?.status).toBe("completed");
    expect(result?.meetingId).toBe(42);
  });

  it("throws HttpStatusError on 503 (transient class)", async () => {
    stub.setResponse({
      status: 503,
      body: "service down",
      contentType: "text/plain",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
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
      "transcriber-api GET /jobs/real failed (503): service down",
    );
  });

  it("throws when 200 body is not a JSON object", async () => {
    stub.setResponse({
      status: 200,
      body: "null",
      contentType: "application/json",
    });
    const client = createRealTranscriberClient(stub.url, "k", createRealHttpClient());
    await expect(
      client.getJobStatus({ jobId: "real", tenantId: SAMPLE_TENANT_ID }),
    ).rejects.toThrow("non-object response");
  });
});

describe("createRealTranscriberClient (constructed shape)", () => {
  it("returns a client exposing the documented Protocol methods", () => {
    const client = createRealTranscriberClient(
      "http://x:8000",
      "",
      createRealHttpClient(),
    );

    expect(Object.keys(client).sort()).toEqual(["getJobStatus", "submitJob", "submitUnavailable"]);
  });
});
