import { createServer } from "node:http";
import type {
  IncomingMessage,
  Server as HttpServer,
  ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";

export interface StubResponse {
  readonly status: number;
  readonly body: string | Buffer;
  readonly contentType: string;
  readonly statusMessage?: string;
  readonly setCookies?: readonly string[];
  readonly headers?: Readonly<Record<string, string>>;
}

export interface StubRequest {
  readonly path: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface StubServer {
  readonly url: string;
  readonly recorded: readonly StubRequest[];
  setResponse(response: StubResponse): void;
  queueResponses(responses: readonly StubResponse[]): void;
  setResponsesByPath(responses: ReadonlyMap<string, StubResponse>): void;
  setResponsesByPathQueue(
    responses: ReadonlyMap<string, readonly StubResponse[]>,
  ): void;
  stop(): Promise<void>;
}

export function extractListeningPort(
  addr: AddressInfo | string | null,
): number {
  if (addr === null) {
    throw new Error(
      "stub HTTP server: address() returned null — server is not listening",
    );
  }
  if (typeof addr === "string") {
    throw new Error(
      `stub HTTP server: address() returned a Unix-socket path "${addr}" — TCP expected`,
    );
  }
  return addr.port;
}

export function buildDefaultStubResponse(): StubResponse {
  return Object.freeze({
    status: 200,
    body: "",
    contentType: "application/json",
  });
}

export function buildQueueExhaustedResponse(): StubResponse {
  return Object.freeze({
    status: 500,
    body: "stub queue exhausted",
    contentType: "text/plain",
  });
}

export function buildStubRequestRecord(
  url: string | undefined,
  method: string | undefined,
  headers: Readonly<
    Record<string, string | readonly string[] | undefined>
  >,
  body: string,
): StubRequest {
  const headerMap: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === "string") {
      headerMap[name] = value;
    }
  }
  return {
    path: url ?? "",
    method: method ?? "",
    headers: Object.freeze(headerMap),
    body,
  };
}

export interface StubSourceSingle {
  readonly mode: "single";
  readonly value: StubResponse;
}

export interface StubSourceQueue {
  readonly mode: "queue";
  readonly remaining: StubResponse[];
}

export interface StubSourceByPath {
  readonly mode: "byPath";
  readonly responses: ReadonlyMap<string, StubResponse>;
}

export interface StubSourceByPathQueue {
  readonly mode: "byPathQueue";
  readonly responses: ReadonlyMap<string, readonly StubResponse[]>;
  readonly cursors: Map<string, number>;
}

export function pullResponseFromSource(
  source: StubSourceSingle | StubSourceQueue | StubSourceByPath | StubSourceByPathQueue,
  requestPath: string | undefined,
): StubResponse {
  if (source.mode === "single") {
    return source.value;
  }
  if (source.mode === "queue") {
    const next = source.remaining.shift();
    if (next === undefined) {
      return buildQueueExhaustedResponse();
    }
    return next;
  }
  const lookupPath = requestPath ?? "";
  if (source.mode === "byPath") {
    const mapped = source.responses.get(lookupPath);
    if (mapped !== undefined) {
      return mapped;
    }
    return Object.freeze({
      status: 404,
      body: `stub server: no response configured for path ${lookupPath}`,
      contentType: "text/plain",
    });
  }
  const queue = source.responses.get(lookupPath);
  if (queue === undefined) {
    return Object.freeze({
      status: 404,
      body: `stub server: no response configured for path ${lookupPath}`,
      contentType: "text/plain",
    });
  }
  const cursor = source.cursors.get(lookupPath) ?? 0;
  source.cursors.set(lookupPath, cursor + 1);
  const response = cursor < queue.length
    ? queue[cursor]
    : queue[queue.length - 1];
  if (response === undefined) {
    return Object.freeze({
      status: 404,
      body: `stub server: no response configured for path ${lookupPath}`,
      contentType: "text/plain",
    });
  }
  return response;
}

const STUB_KEEP_ALIVE_MS = 600_000;

export async function startStubServer(): Promise<StubServer> {
  const recorded: StubRequest[] = [];
  let source: StubSourceSingle | StubSourceQueue | StubSourceByPath | StubSourceByPathQueue = {
    mode: "single",
    value: buildDefaultStubResponse(),
  };

  const server: HttpServer = createServer(
    (req: IncomingMessage, res: ServerResponse): void => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
      });
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        recorded.push(
          buildStubRequestRecord(req.url, req.method, req.headers, body),
        );
        const response = pullResponseFromSource(source, req.url);
        res.statusCode = response.status;
        if (response.statusMessage !== undefined) {
          res.statusMessage = response.statusMessage;
        }
        res.setHeader("Content-Type", response.contentType);
        if (response.setCookies !== undefined) {
          res.setHeader("Set-Cookie", [...response.setCookies]);
        }
        if (response.headers !== undefined) {
          for (const [name, value] of Object.entries(response.headers)) {
            res.setHeader(name, value);
          }
        }
        res.end(response.body);
      });
    },
  );

  server.keepAliveTimeout = STUB_KEEP_ALIVE_MS;

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });

  const port = extractListeningPort(server.address());
  const url = `http://127.0.0.1:${String(port)}`;

  let stopped = false;
  return {
    url,
    recorded,
    setResponse(response: StubResponse): void {
      source = { mode: "single", value: response };
    },
    queueResponses(responses: readonly StubResponse[]): void {
      source = { mode: "queue", remaining: [...responses] };
    },
    setResponsesByPath(responses: ReadonlyMap<string, StubResponse>): void {
      source = { mode: "byPath", responses };
    },
    setResponsesByPathQueue(
      responses: ReadonlyMap<string, readonly StubResponse[]>,
    ): void {
      source = {
        mode: "byPathQueue",
        responses,
        cursors: new Map<string, number>(),
      };
    },
    stop: (): Promise<void> => {
      if (stopped) {
        return Promise.resolve();
      }
      stopped = true;
      return new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((err?: Error) => {
          if (err !== undefined) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    },
  };
}
