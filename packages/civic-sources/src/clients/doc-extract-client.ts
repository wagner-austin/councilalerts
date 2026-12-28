import type { CategorySlug } from "@councilalerts/shared";
import type { HttpClient } from "@councilalerts/shared";
import type { IngestibleFormatSlug } from "@councilalerts/shared";
import { ExtractJobStatus } from "@councilalerts/shared";
import type { PageSpan } from "../parsers/meeting-types/page-span.js";
import {
  readString,
  requireNumber,
  requireMember,
  requireString,
} from "@councilalerts/shared";
import { requestExtractQueuePosition, type ExtractQueuePositionResponse } from "./doc-extract-queue-position.js";
import { jobServiceHeaders, readJobServiceRecord, requireJobServiceOk } from "./job-service.js";

export interface ExtractionJobResponse {
  readonly jobId: string;
  readonly status: ExtractJobStatus;
  readonly title: string;
  readonly source: string;
  readonly category: string;
  readonly fileKey: string;
  readonly pagesTotal: number;
  readonly pagesDone: number;
  readonly documentId: string;
  readonly error: string;
  readonly attemptCount: number;
  readonly priority: number;
}

export function decodeExtractionJobResponse(
  raw: Record<string, unknown>,
): ExtractionJobResponse {
  const jobId = requireString(raw["job_id"], "job_id");
  const statusRaw = requireString(raw["status"], "status");
  const status = requireMember(statusRaw, "ExtractionJob.status", ExtractJobStatus);
  return {
    jobId,
    status,
    title: requireString(raw["title"], "title"),
    source: readString(raw, "source") ?? "",
    category: requireString(raw["category"], "category"),
    fileKey: requireString(raw["file_key"], "file_key"),
    pagesTotal: requireNumber(raw["pages_total"], "pages_total"),
    pagesDone: requireNumber(raw["pages_done"], "pages_done"),
    documentId: readString(raw, "document_id") ?? "",
    error: readString(raw, "error") ?? "",
    attemptCount: requireNumber(raw["attempt_count"], "attempt_count"),
    priority: requireNumber(raw["priority"], "priority"),
  };
}

export interface SubmitExtractJobParams {
  readonly title: string;
  readonly fileKey: string;
  readonly category: string;
  readonly source: string;

  readonly tenantId: string;

  readonly format: IngestibleFormatSlug;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly watcherRunId: number | null;

  readonly priority: number;
}

export interface SubmitExtractJobFromUrlParams {
  readonly title: string;
  readonly downloadUrl: string;
  readonly category: CategorySlug;

  readonly tenantId: string;
  readonly source: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly watcherRunId: number | null;

  readonly priority: number;

  readonly downloadHeaders?: Readonly<Record<string, string>>;

  readonly dedupKey?: string;

  readonly pages?: PageSpan;
}

export interface GetExtractJobStatusParams {
  readonly jobId: string;

  readonly tenantId: string;
}

export interface ExtractClient {

  readonly submitJob: (
    params: SubmitExtractJobParams,
  ) => Promise<ExtractionJobResponse>;

  readonly submitJobFromUrl: (
    params: SubmitExtractJobFromUrlParams,
  ) => Promise<ExtractionJobResponse>;

  readonly getJobStatus: (
    params: GetExtractJobStatusParams,
  ) => Promise<ExtractionJobResponse | undefined>;

  readonly getQueuePosition: (
    params: GetExtractJobStatusParams,
  ) => Promise<ExtractQueuePositionResponse | undefined>;

  readonly fetchWafFile: (fileUrl: string) => Promise<Uint8Array>;
}

export function createRealExtractClient(
  baseUrl: string,
  apiKey: string,
  client: HttpClient,
): ExtractClient {
  const authHeaders = jobServiceHeaders(apiKey);

  return {
    submitJob: async (params): Promise<ExtractionJobResponse> => {
      const url = new URL("/jobs", baseUrl);
      url.searchParams.set("title", params.title);
      url.searchParams.set("file_key", params.fileKey);
      url.searchParams.set("category", params.category);
      url.searchParams.set("format", params.format);
      url.searchParams.set("source", params.source);
      url.searchParams.set("tenant_id", params.tenantId);
      url.searchParams.set("metadata", JSON.stringify(params.metadata));
      if (params.watcherRunId !== null) {
        url.searchParams.set("watcher_run_id", String(params.watcherRunId));
      }
      url.searchParams.set("priority", String(params.priority));

      const response = await client.post(url.toString(), {
        headers: authHeaders,
        body: "",
      });
      return decodeExtractionJobResponse(readJobServiceRecord(response, "doc-extract-api POST /jobs"));
    },

    submitJobFromUrl: async (params): Promise<ExtractionJobResponse> => {
      const url = new URL("/jobs/from_url", baseUrl);
      url.searchParams.set("title", params.title);
      url.searchParams.set("download_url", params.downloadUrl);
      url.searchParams.set("category", params.category);
      url.searchParams.set("tenant_id", params.tenantId);
      url.searchParams.set("source", params.source);
      url.searchParams.set("metadata", JSON.stringify(params.metadata));
      if (params.watcherRunId !== null) {
        url.searchParams.set("watcher_run_id", String(params.watcherRunId));
      }
      url.searchParams.set("priority", String(params.priority));
      if (params.downloadHeaders !== undefined) {
        url.searchParams.set(
          "download_headers",
          JSON.stringify(params.downloadHeaders),
        );
      }
      if (params.dedupKey !== undefined) {
        url.searchParams.set("dedup_key", params.dedupKey);
      }
      if (params.pages !== undefined) {
        url.searchParams.set("page_first", String(params.pages.first));
        url.searchParams.set("page_last", String(params.pages.last));
      }

      const response = await client.post(url.toString(), {
        headers: authHeaders,
        body: "",
      });
      return decodeExtractionJobResponse(readJobServiceRecord(response, "doc-extract-api POST /jobs/from_url"));
    },

    getJobStatus: async (
      params,
    ): Promise<ExtractionJobResponse | undefined> => {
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
      return decodeExtractionJobResponse(readJobServiceRecord(response, `doc-extract-api GET /jobs/${params.jobId}`));
    },

    getQueuePosition: (params) =>
      requestExtractQueuePosition(client, baseUrl, authHeaders, params.jobId, params.tenantId),

    fetchWafFile: async (fileUrl: string): Promise<Uint8Array> => {
      const url = new URL("/files/waf", baseUrl);
      url.searchParams.set("url", fileUrl);
      const response = await client.get(url.toString(), { headers: authHeaders });
      return requireJobServiceOk(response, `doc-extract-api GET /files/waf for ${fileUrl}`).bytes;
    },
  };
}
