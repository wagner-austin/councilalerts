import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import type { RequestHeaders } from "./protocols.js";

const REQUEST_ID_HEADER = "x-request-id";

interface RequestContextStore {
  readonly requestId: string;
}

const requestContextStorage = new AsyncLocalStorage<RequestContextStore>();

export function generateRequestId(): string {
  return randomBytes(12).toString("hex");
}

export function extractRequestId(
  headers: RequestHeaders,
): string | undefined {
  const value = headers[REQUEST_ID_HEADER];
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  return undefined;
}

export function peekRequestId(): string | undefined {
  const rid = requestContextStorage.getStore()?.requestId;
  if (rid === undefined || rid === "") {
    return undefined;
  }
  return rid;
}

export function setRequestId(requestId: string): void {
  requestContextStorage.enterWith({ requestId });
}

export function resetRequestId(): void {
  requestContextStorage.enterWith({ requestId: "" });
}

export function runWithRequestId<T>(
  requestId: string,
  fn: () => Promise<T>,
): Promise<T> {
  return requestContextStorage.run({ requestId }, fn);
}
