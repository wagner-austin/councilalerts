import { createRealHttpClient, type HttpClient } from "@councilalerts/shared";
import { Agent } from "undici";

import { fetchThrough } from "./http.js";

export const OCR_TIMEOUT_MS = 900_000;

export interface OcrTimeouts {

  readonly wallClockMs: number;

  readonly idleMs: number;
}

export function createOcrHttpClient(timeouts: OcrTimeouts): HttpClient {
  const dispatcher = new Agent({ headersTimeout: timeouts.idleMs, bodyTimeout: timeouts.idleMs });
  return createRealHttpClient({ fetchImpl: fetchThrough(dispatcher), wallClockTimeoutMs: timeouts.wallClockMs });
}
