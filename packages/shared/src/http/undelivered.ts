import { isRecord } from "../validation/predicates.js";

export const UNDELIVERED_SOCKET_CODES: ReadonlySet<string> = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

export function fetchFailedCode(err: unknown): string | undefined {
  if (!(err instanceof TypeError) || !isRecord(err.cause)) return undefined;
  const code = err.cause["code"];
  return typeof code === "string" ? code : undefined;
}

export function isUndeliveredRequest(err: unknown): boolean {
  const code = fetchFailedCode(err);
  return code !== undefined && UNDELIVERED_SOCKET_CODES.has(code);
}
