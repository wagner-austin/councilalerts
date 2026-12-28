import { HttpStatusError } from "@councilalerts/shared";
import type { HttpResponse } from "@councilalerts/shared";

export function requireOk(response: HttpResponse, failure: string, address: string): HttpResponse {
  if (response.status < 200 || response.status >= 300) {
    throw new HttpStatusError(`${failure}: HTTP ${String(response.status)} for ${address}`, response.status, response.body);
  }
  return response;
}
