import { BODY_BYTES_PER_SECOND_FLOOR, bodyReadBudgetMs, createRealHttpClient, createRetryMiddleware, createStructuredLogger, formatErrorChain, isUndeliveredRequest, realSleep, type HttpClient, type HttpMiddleware, type HttpResponse, type InFlightLimiter, type RetriedMethod, type StreamingHttpResponse } from "@councilalerts/shared";
import { isRetryableTransportFailure } from "./transport-failure.js";

import { Agent } from "undici";

import { agencySendsAgainOn } from "./agency-answers.js";
import { acquireOutboundToken } from "./rate-limit.js";

const log = createStructuredLogger("watcher");

const DEFAULT_HTTP_GET_TIMEOUT_MS = 60_000;

const DEFAULT_HTTP_POST_TIMEOUT_MS = 30_000;

const HTTP_WALL_CLOCK_TIMEOUT_MS = 90_000;

const AGENCY_MAX_HEADER_BYTES = 65_536;

const agencyPool = new Agent({ maxHeaderSize: AGENCY_MAX_HEADER_BYTES });

let _httpGetTimeoutMs = DEFAULT_HTTP_GET_TIMEOUT_MS;
let _httpPostTimeoutMs = DEFAULT_HTTP_POST_TIMEOUT_MS;
let _httpWallClockMs = HTTP_WALL_CLOCK_TIMEOUT_MS;

export function setHttpTimeoutsForTesting(
  getMs: number,
  postMs: number,
  wallClockMs?: number,
): void {
  _httpGetTimeoutMs = getMs;
  _httpPostTimeoutMs = postMs;
  if (wallClockMs !== undefined) {
    _httpWallClockMs = wallClockMs;
  }
}

export function resetHttpTimeoutsForTesting(): void {
  _httpGetTimeoutMs = DEFAULT_HTTP_GET_TIMEOUT_MS;
  _httpPostTimeoutMs = DEFAULT_HTTP_POST_TIMEOUT_MS;
  _httpWallClockMs = HTTP_WALL_CLOCK_TIMEOUT_MS;
}

export class WatcherHttpTimeoutError extends Error {

  constructor(method: string, url: string, timeoutMs: number, cause: DOMException) {
    super(`${method} ${url}: timed out after ${String(timeoutMs)}ms`, { cause });
    this.name = "WatcherHttpTimeoutError";
  }
}

export async function timeoutBoundFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const timeoutMs =
    method === "POST" ? _httpPostTimeoutMs : _httpGetTimeoutMs;
  const url = typeof input === "string"
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url;
  const controller = new AbortController();
  const arm = (ms: number): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(() => {
      controller.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    }, ms);
    timer.unref();
    return timer;
  };
  const headersTimer = arm(timeoutMs);
  try {
    const response = await fetchThrough(agencyPool)(url, { ...(init ?? {}), signal: controller.signal });
    clearTimeout(headersTimer);

    arm(bodyReadBudgetMs(timeoutMs, response.headers.get("content-length"), BODY_BYTES_PER_SECOND_FLOOR));
    return response;
  } catch (err: unknown) {
    clearTimeout(headersTimer);
    if (err instanceof DOMException && err.name === "TimeoutError") {

      throw new WatcherHttpTimeoutError(method, url, timeoutMs, err);
    }
    throw err;
  }
}

interface DispatchedRequestInit extends RequestInit {
  readonly dispatcher: Agent;
}

export function fetchThrough(
  dispatcher: Agent,
): (input: string | URL | Request, init?: RequestInit) => Promise<Response> {
  return (input, init) => {
    const dispatched: DispatchedRequestInit = { ...init, dispatcher };
    return globalThis.fetch(input, dispatched);
  };
}

const rateLimitMiddleware: HttpMiddleware = (next: HttpClient): HttpClient => ({
  async get(url, options): Promise<HttpResponse> {
    await acquireOutboundToken(new URL(url));
    return next.get(url, options);
  },
  async post(url, options): Promise<HttpResponse> {
    return next.post(url, options);
  },
  async stream(url, options): Promise<StreamingHttpResponse> {

    await acquireOutboundToken(new URL(url));
    return next.stream(url, options);
  },
});

const AGENCY_ATTEMPTS = 3;

const INTERNAL_API_ATTEMPTS = 6;

const DEFAULT_RETRY_BASE_DELAY_MS = 2_000;

let _retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS;

export function setRetryDelayForTesting(baseDelayMs: number): void {
  _retryBaseDelayMs = baseDelayMs;
}

export function resetRetryDelayForTesting(): void {
  _retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS;
}

export function isRetryableWatcherFailure(err: unknown): boolean {
  return err instanceof WatcherHttpTimeoutError || isRetryableTransportFailure(err);
}

function logRetry(method: RetriedMethod, url: string, failedAttempt: number, attempts: number, err: unknown): void {
  log(
    "warn",
    `[http-retry] ${method} ${url}: attempt ${String(failedAttempt)}/${String(attempts)} failed, retrying: ${formatErrorChain(err)}`,
  );
}

export function createWatcherHttpClient(): HttpClient {
  return _buildWatcherHttpClient(AGENCY_ATTEMPTS, agencySendsAgainOn, []);
}

export function createInternalApiHttpClient(limiter: InFlightLimiter): HttpClient {
  return _buildWatcherHttpClient(INTERNAL_API_ATTEMPTS, noAnswerSentAgain, [limiter.middleware]);
}

function noAnswerSentAgain(): boolean {
  return false;
}

function _buildWatcherHttpClient(
  attempts: number,
  sendsAgainOn: (url: string, status: number) => boolean,
  innermost: readonly HttpMiddleware[],
): HttpClient {
  return createRealHttpClient({
    middleware: [
      createRetryMiddleware({
        attempts,
        delayBeforeAttemptMs: (attempt) => _retryBaseDelayMs * 2 ** (attempt - 2),
        isRetryable: isRetryableWatcherFailure,
        isUndelivered: isUndeliveredRequest,
        sendsAgainOn,
        sleep: realSleep,
        onRetry: logRetry,
      }),
      rateLimitMiddleware,
      ...innermost,
    ],
    fetchImpl: timeoutBoundFetch,
    wallClockTimeoutMs: _httpWallClockMs,
  });
}
