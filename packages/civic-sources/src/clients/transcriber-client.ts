import type { HttpClient } from "@councilalerts/shared";
import { encodeDownloadAccess } from "../parsers/download-access.js";
import type { MeetingType } from "../parsers/meeting/meeting-type.js";
import { jobServiceHeaders, readJobServiceRecord } from "./job-service.js";
import { buildUnavailableJobUrl, type SubmitUnavailableRecordingParams } from "./transcriber-unavailable.js";
import type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
} from "../parsers/download-access.js";
import { TranscribeJobStatus } from "@councilalerts/shared";
import { requireMember } from "@councilalerts/shared";
import { encodePlatformKey, type PlatformKey } from "@councilalerts/shared";
import {
  readString,
  requireNumber,
  requireOptionalNumber,
  requireOptionalString,
  requireString,
} from "@councilalerts/shared";

interface TranscriptionJobResponse {
  readonly jobId: string;
  readonly tenantId: string;
  readonly status: TranscribeJobStatus;
  readonly title: string;
  readonly source: string;

  readonly meetingId: number;
  readonly language: string;
  readonly durationSeconds: number;
  readonly secondsDone: number;

  readonly transcriptId: string | null;
  readonly error: string;

  readonly createdAt: string;

  readonly startedAt: string | null;

  readonly completedAt: string | null;

  readonly visibleAt: string;

  readonly workerId: string | null;

  readonly watcherRunId: number | null;

  readonly isNew: boolean | null;

  readonly attemptCount: number;
}

export function decodeTranscriptionJobResponse(
  raw: Record<string, unknown>,
): TranscriptionJobResponse {
  const jobId = requireString(raw["job_id"], "job_id");
  const statusRaw = requireString(raw["status"], "status");
  const status = requireMember(statusRaw, "TranscriptionJob.status", TranscribeJobStatus);
  return {
    jobId,
    tenantId: requireString(raw["tenant_id"], "tenant_id"),
    status,
    title: requireString(raw["title"], "title"),
    source: requireString(raw["source"], "source"),
    meetingId: requireNumber(raw["meeting_id"], "meeting_id"),
    language: requireString(raw["language"], "language"),
    durationSeconds: requireNumber(raw["duration_seconds"], "duration_seconds"),
    secondsDone: requireNumber(raw["seconds_done"], "seconds_done"),
    transcriptId: requireOptionalString(raw["transcript_id"], "transcript_id"),
    error: readString(raw, "error") ?? "",
    createdAt: requireString(raw["created_at"], "created_at"),
    startedAt: requireOptionalString(raw["started_at"], "started_at"),
    completedAt: requireOptionalString(raw["completed_at"], "completed_at"),
    visibleAt: requireString(raw["visible_at"], "visible_at"),
    workerId: requireOptionalString(raw["worker_id"], "worker_id"),
    watcherRunId: requireOptionalNumber(raw["watcher_run_id"], "watcher_run_id"),
    isNew: _decodeNullableBoolean(raw["is_new"], "is_new"),
    attemptCount: requireNumber(raw["attempt_count"], "attempt_count"),
  };
}

function _decodeNullableBoolean(value: unknown, field: string): boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "boolean") {
    return value;
  }
  throw new Error(`${field} must be a boolean or null, got ${typeof value}`);
}

export interface SubmitTranscriptionJobParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly platformKeys: readonly PlatformKey[];

  readonly audioUrl: string;

  readonly title: string;

  readonly date: string;

  readonly meetingType: MeetingType;

  readonly watcherRunId: number | null;

  readonly priority: number;

  readonly videoPassword: string;

  readonly access: DownloadAccessOpen | DownloadAccessHeaders;
}

interface GetTranscriptionJobStatusParams {
  readonly jobId: string;

  readonly tenantId: string;
}

export interface TranscriberClient {

  readonly submitJob: (
    params: SubmitTranscriptionJobParams,
  ) => Promise<TranscriptionJobResponse>;

  readonly submitUnavailable: (
    params: SubmitUnavailableRecordingParams,
  ) => Promise<TranscriptionJobResponse>;

  readonly getJobStatus: (
    params: GetTranscriptionJobStatusParams,
  ) => Promise<TranscriptionJobResponse | undefined>;
}

export function createRealTranscriberClient(
  baseUrl: string,
  apiKey: string,
  client: HttpClient,
): TranscriberClient {
  const authHeaders = jobServiceHeaders(apiKey);

  return {
    submitJob: async (params): Promise<TranscriptionJobResponse> => {
      const url = new URL("/jobs", baseUrl);
      url.searchParams.set("tenant_id", params.tenantId);
      url.searchParams.set("jurisdiction", params.jurisdiction);
      url.searchParams.set("body_slug", params.bodySlug);
      url.searchParams.set("audio_url", params.audioUrl);
      url.searchParams.set("title", params.title);
      url.searchParams.set("date", params.date);
      url.searchParams.set("meeting_type", params.meetingType);
      if (params.watcherRunId !== null) {
        url.searchParams.set("watcher_run_id", String(params.watcherRunId));
      }
      url.searchParams.set("priority", String(params.priority));
      url.searchParams.set("video_password", params.videoPassword);

      url.searchParams.set(
        "download_access",
        JSON.stringify(encodeDownloadAccess(params.access)),
      );
      url.searchParams.set(
        "platform_keys",
        JSON.stringify(params.platformKeys.map(encodePlatformKey)),
      );

      const response = await client.post(url.toString(), {
        headers: authHeaders,
        body: "",
      });
      return decodeTranscriptionJobResponse(readJobServiceRecord(response, "transcriber-api POST /jobs"));
    },

    submitUnavailable: async (params): Promise<TranscriptionJobResponse> => {
      const response = await client.post(buildUnavailableJobUrl(baseUrl, params), {
        headers: authHeaders,
        body: "",
      });
      return decodeTranscriptionJobResponse(readJobServiceRecord(response, "transcriber-api POST /jobs/unavailable"));
    },

    getJobStatus: async (
      params,
    ): Promise<TranscriptionJobResponse | undefined> => {
      const url = new URL(
        `/jobs/${encodeURIComponent(params.jobId)}`,
        baseUrl,
      );
      url.searchParams.set("tenant_id", params.tenantId);
      const response = await client.get(url.toString(), {
        headers: authHeaders,
      });
      if (response.status === 404) {
        return undefined;
      }
      return decodeTranscriptionJobResponse(readJobServiceRecord(response, `transcriber-api GET /jobs/${params.jobId}`));
    },
  };
}
