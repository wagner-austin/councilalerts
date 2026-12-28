import {
  HttpBodyReadError,
  HttpWallClockTimeoutError,
} from "./client.js";
import type {
  HttpResponse,
} from "./types.js";

export async function _withWallClock<T>(
  op: () => Promise<T>,
  timeoutMs: number,
  url: string,
  method: string,
  onTimerScheduled: (ms: number) => void,
): Promise<T> {
  onTimerScheduled(timeoutMs);

  let timerHandle!: ReturnType<typeof globalThis.setTimeout>;
  const alarm = new Promise<never>((_, reject) => {
    timerHandle = globalThis.setTimeout(() => {
      reject(new HttpWallClockTimeoutError(url, method, timeoutMs));
    }, timeoutMs);
  });
  try {
    return await Promise.race<T>([op(), alarm]);
  } finally {
    globalThis.clearTimeout(timerHandle);
  }
}

export function snapshotResponseMetadata(response: Response): {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly setCookies: readonly string[];
  readonly url: string;
} {
  const headers: Record<string, string> = {};
  response.headers.forEach((value: string, key: string) => {
    const lower = key.toLowerCase();

    if (lower === "set-cookie") {
      return;
    }
    headers[lower] = value;
  });
  const setCookies: readonly string[] = Object.freeze(
    response.headers.getSetCookie(),
  );
  return {
    status: response.status,
    headers: Object.freeze(headers),
    setCookies,
    url: response.url,
  };
}

export async function materializeResponse(response: Response, method: string): Promise<HttpResponse> {
  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await response.arrayBuffer();
  } catch (cause: unknown) {
    throw new HttpBodyReadError(response.url, method, cause);
  }
  const bytes = new Uint8Array(arrayBuffer);
  const meta = snapshotResponseMetadata(response);

  let decoded: string | null = null;
  return Object.freeze({
    status: meta.status,
    headers: meta.headers,
    setCookies: meta.setCookies,
    url: meta.url,
    get body(): string {
      if (decoded === null) {
        decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      }
      return decoded;
    },
    bytes,
  });
}
