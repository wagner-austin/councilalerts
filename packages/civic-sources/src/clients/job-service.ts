import { type HttpResponse, HttpStatusError, isRecord } from "@councilalerts/shared";

export function jobServiceHeaders(apiKey: string): Readonly<Record<string, string>> {
  return Object.freeze({ "x-api-key": apiKey });
}

export function requireJobServiceOk(response: HttpResponse, call: string): HttpResponse {
  if (response.status !== 200) {
    throw new HttpStatusError(`${call} failed (${String(response.status)}): ${response.body}`, response.status, response.body);
  }
  return response;
}

export function readJobServiceRecord(response: HttpResponse, call: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(requireJobServiceOk(response, call).body);
  if (!isRecord(parsed)) {
    throw new Error(`${call} returned non-object response`);
  }
  return parsed;
}
