import { HttpBodyReadError, HttpWallClockTimeoutError } from "@councilalerts/shared";
import { fetchFailedCode, isUndeliveredRequest } from "@councilalerts/shared";

export const RETRYABLE_SOCKET_CODES: ReadonlySet<string> = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
]);

export function isRetryableTransportFailure(err: unknown): boolean {
  if (err instanceof HttpWallClockTimeoutError) return true;
  if (err instanceof HttpBodyReadError) {
    if (err.cause instanceof DOMException) return err.cause.name === "TimeoutError";
    const bodyCode = fetchFailedCode(err.cause);
    return bodyCode !== undefined && RETRYABLE_SOCKET_CODES.has(bodyCode);
  }
  if (isUndeliveredRequest(err)) return true;
  const code = fetchFailedCode(err);
  return code !== undefined && RETRYABLE_SOCKET_CODES.has(code);
}
