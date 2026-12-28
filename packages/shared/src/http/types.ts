export interface HttpResponse {
  readonly status: number;

  readonly headers: Readonly<Record<string, string>>;

  readonly setCookies: readonly string[];

  readonly url: string;

  readonly body: string;

  readonly bytes: Uint8Array;
}

export interface StreamingHttpResponse {
  readonly status: number;

  readonly headers: Readonly<Record<string, string>>;

  readonly setCookies: readonly string[];

  readonly url: string;

  readonly body: ReadableStream<Uint8Array> | null;
}

export interface HttpGetOptions {
  readonly headers?: Readonly<Record<string, string>>;
}

export interface HttpPostOptions {
  readonly headers?: Readonly<Record<string, string>>;

  readonly body: string | Uint8Array;
}

export function httpBodyAsText(body: string | Uint8Array): string {
  return typeof body === "string" ? body : Buffer.from(body).toString("base64url");
}

export interface HttpClient {

  get(url: string, options?: HttpGetOptions): Promise<HttpResponse>;

  post(url: string, options: HttpPostOptions): Promise<HttpResponse>;

  stream(url: string, options?: HttpGetOptions): Promise<StreamingHttpResponse>;
}

export interface HttpDeleter {

  delete(url: string, options?: HttpGetOptions): Promise<HttpResponse>;
}

export interface HttpMiddleware {
  (next: HttpClient): HttpClient;
}

export interface CreateRealHttpClientOptions extends HttpTransportOptions {

  readonly middleware?: readonly HttpMiddleware[];
}

export interface HttpTransportOptions {

  readonly fetchImpl?: typeof globalThis.fetch;

  readonly wallClockTimeoutMs?: number;

  readonly onTimerScheduled?: (ms: number) => void;
}
