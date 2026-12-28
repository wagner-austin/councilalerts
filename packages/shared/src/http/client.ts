import { BODY_BYTES_PER_SECOND_FLOOR, bodyReadBudgetMs } from "./body-budget.js";
import {
  _withWallClock,
  materializeResponse,
  snapshotResponseMetadata,
} from "./internals.js";
import type {
  CreateRealHttpClientOptions,
  HttpClient,
  HttpDeleter,
  HttpGetOptions,
  HttpMiddleware,
  HttpPostOptions,
  HttpResponse,
  HttpTransportOptions,
  StreamingHttpResponse,
} from "./types.js";

const DEFAULT_HTTP_WALL_CLOCK_TIMEOUT_MS = 300_000;

export class HttpBodyReadError extends Error {
  readonly url: string;
  readonly method: string;

  constructor(url: string, method: string, cause: unknown) {
    const reason = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
    super(`${method} ${url}: reading the response body failed after its headers arrived (${reason})`, { cause });
    this.name = "HttpBodyReadError";
    this.url = url;
    this.method = method;
  }
}

export class HttpWallClockTimeoutError extends Error {
  readonly url: string;
  readonly method: string;
  readonly timeoutMs: number;

  constructor(url: string, method: string, timeoutMs: number) {
    super(
      `${method} ${url}: wall-clock guard fired after ${String(timeoutMs)}ms — ` +
        `underlying fetch() + arrayBuffer() never settled (likely undici ` +
        `arrayBuffer-abort bug against a silently-half-closed socket)`,
    );
    this.name = "HttpWallClockTimeoutError";
    this.url = url;
    this.method = method;
    this.timeoutMs = timeoutMs;
  }
}

export function createRealHttpClient(
  opts: CreateRealHttpClientOptions = {},
): HttpClient {
  const { fetchImpl, wallClockMs, onTimerScheduled } = resolveTransport(opts);
  const base: HttpClient = {
    async get(
      url: string,
      options?: HttpGetOptions,
    ): Promise<HttpResponse> {
      const init: RequestInit = { method: "GET" };
      if (options?.headers !== undefined) {
        init.headers = { ...options.headers };
      }
      return guardedRequest(fetchImpl, url, init, "GET", wallClockMs, onTimerScheduled);
    },
    async post(
      url: string,
      options: HttpPostOptions,
    ): Promise<HttpResponse> {
      const init: RequestInit = {
        method: "POST",

        body:
          typeof options.body === "string"
            ? options.body
            : new Uint8Array(options.body),
      };
      if (options.headers !== undefined) {
        init.headers = { ...options.headers };
      }
      return guardedRequest(fetchImpl, url, init, "POST", wallClockMs, onTimerScheduled);
    },
    async stream(
      url: string,
      options?: HttpGetOptions,
    ): Promise<StreamingHttpResponse> {

      const init: RequestInit = { method: "GET" };
      if (options?.headers !== undefined) {
        init.headers = { ...options.headers };
      }
      const response = await fetchImpl(url, init);
      const meta = snapshotResponseMetadata(response);
      return Object.freeze({
        status: meta.status,
        headers: meta.headers,
        setCookies: meta.setCookies,
        url: meta.url,
        body: response.body,
      });
    },
  };
  const middleware: readonly HttpMiddleware[] = opts.middleware ?? [];

  return middleware.reduceRight<HttpClient>(
    (innerClient, mw) => mw(innerClient),
    base,
  );
}

export function createRealHttpDeleter(
  opts: HttpTransportOptions = {},
): HttpDeleter {
  const { fetchImpl, wallClockMs, onTimerScheduled } = resolveTransport(opts);
  return Object.freeze({
    async delete(url: string, options?: HttpGetOptions): Promise<HttpResponse> {
      const init: RequestInit = { method: "DELETE" };
      if (options?.headers !== undefined) {
        init.headers = { ...options.headers };
      }
      return guardedRequest(fetchImpl, url, init, "DELETE", wallClockMs, onTimerScheduled);
    },
  });
}

interface ResolvedTransport {
  readonly fetchImpl: typeof globalThis.fetch;
  readonly wallClockMs: number;
  readonly onTimerScheduled: (ms: number) => void;
}

function resolveTransport(opts: HttpTransportOptions): ResolvedTransport {
  return {
    fetchImpl: opts.fetchImpl ?? globalThis.fetch.bind(globalThis),
    wallClockMs: opts.wallClockTimeoutMs ?? DEFAULT_HTTP_WALL_CLOCK_TIMEOUT_MS,
    onTimerScheduled: opts.onTimerScheduled ?? ((_ms: number): void => { /* no-op */ }),
  };
}

async function guardedRequest(
  fetchImpl: typeof globalThis.fetch,
  url: string,
  init: RequestInit,
  method: string,
  wallClockMs: number,
  onTimerScheduled: (ms: number) => void,
): Promise<HttpResponse> {
  const response = await _withWallClock(() => fetchImpl(url, init), wallClockMs, url, method, onTimerScheduled);
  const bodyMs = bodyReadBudgetMs(wallClockMs, response.headers.get("content-length"), BODY_BYTES_PER_SECOND_FLOOR);
  return _withWallClock(() => materializeResponse(response, method), bodyMs, url, method, onTimerScheduled);
}
