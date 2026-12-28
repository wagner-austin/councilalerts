import { type HttpClient, requireNumber, requireString } from "@councilalerts/shared";
import { readJobServiceRecord } from "./job-service.js";

export interface ExtractQueuePositionResponse {
  readonly jobId: string;

  readonly queuePosition: number | null;
}

export function decodeExtractQueuePositionResponse(
  raw: Record<string, unknown>,
): ExtractQueuePositionResponse {
  const position = raw["queue_position"];
  return {
    jobId: requireString(raw["job_id"], "job_id"),
    queuePosition: position === null ? null : requireNumber(position, "queue_position"),
  };
}

export async function requestExtractQueuePosition(
  client: HttpClient,
  baseUrl: string,
  headers: Readonly<Record<string, string>>,
  jobId: string,
  tenantId: string,
): Promise<ExtractQueuePositionResponse | undefined> {
  const url = new URL(`/jobs/${encodeURIComponent(jobId)}/queue_position`, baseUrl);
  url.searchParams.set("tenant_id", tenantId);
  const response = await client.get(url.toString(), { headers });
  if (response.status === 404) {
    return undefined;
  }
  return decodeExtractQueuePositionResponse(
    readJobServiceRecord(response, `doc-extract-api GET /jobs/${jobId}/queue_position`),
  );
}
