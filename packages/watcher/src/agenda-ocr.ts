import type { OcrClient } from "@councilalerts/civic-sources";
import type { DbPool } from "@councilalerts/db";
import { requireEnv } from "@councilalerts/shared";
import { createRealOcrClient, DEFAULT_OCR_REQUEST_LIMITS } from "./clients/doc-extract-ocr-client.js";
import { createStoredOcrClient } from "./clients/stored-ocr.js";
import { createOcrHttpClient, OCR_TIMEOUT_MS } from "./http-ocr.js";
import { createPgOcrPageStore } from "./ocr-page-store.js";

export function createAgendaOcr(env: Readonly<Record<string, string | undefined>>, pool: DbPool): OcrClient {
  const extractOcrUrl = requireEnv(
    env,
    "DOC_EXTRACT_OCR_URL",
    "Base URL of doc-extract-ocr for scanned agenda page OCR.",
  );
  const extractOcrApiKey = requireEnv(
    env,
    "DOC_EXTRACT_OCR_API_KEY",
    "API key for authenticating requests to doc-extract-ocr.",
  );
  return createStoredOcrClient(
    createRealOcrClient(
      extractOcrUrl,
      extractOcrApiKey,
      createOcrHttpClient({ wallClockMs: OCR_TIMEOUT_MS, idleMs: OCR_TIMEOUT_MS }),
      DEFAULT_OCR_REQUEST_LIMITS,
    ),
    createPgOcrPageStore(pool),
  );
}
