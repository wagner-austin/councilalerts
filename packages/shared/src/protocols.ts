import type { IncomingMessage, ServerResponse } from "node:http";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export interface TransportProto {
  start(): Promise<void>;
  close(): Promise<void>;
  send(
    message: unknown,
    options?: { readonly relatedRequestId?: unknown },
  ): Promise<void>;
}

export interface McpServerProto {
  connect(transport: TransportProto): Promise<void>;
}

export interface StdioTransportCtor {
  new (): TransportProto;
}

export interface ListedToolProto {
  readonly name: string;
  readonly description?: string;

  readonly inputSchema: unknown;
}

export interface ToolListPageProto {
  readonly tools: readonly ListedToolProto[];
  readonly nextCursor?: string;
}

export interface McpClientProto {
  connect(transport: TransportProto): Promise<void>;
  listTools(params: { readonly cursor?: string }): Promise<ToolListPageProto>;
  close(): Promise<void>;
}

export interface McpClientCtor {
  new (info: { readonly name: string; readonly version: string }): McpClientProto;
}

export interface McpToolCallerProto {
  connect(transport: TransportProto): Promise<void>;
  callTool(params: {
    readonly name: string;
    readonly arguments: Readonly<Record<string, unknown>>;
  }): Promise<CallToolResult>;
  close(): Promise<void>;
}

export interface McpToolCallerCtor {
  new (info: { readonly name: string; readonly version: string }): McpToolCallerProto;
}

export interface McpListingToolCallerProto {
  connect(transport: TransportProto): Promise<void>;
  listTools(params: { readonly cursor?: string }): Promise<ToolListPageProto>;
  callTool(params: {
    readonly name: string;
    readonly arguments: Readonly<Record<string, unknown>>;
  }): Promise<CallToolResult>;
  close(): Promise<void>;
}

export interface McpListingToolCallerCtor {
  new (info: { readonly name: string; readonly version: string }): McpListingToolCallerProto;
}

export interface ServerCtor {
  new (
    info: { readonly name: string; readonly version: string },
    opts: {
      readonly capabilities: {
        readonly tools: Record<string, never>;
      };

      readonly instructions?: string;
    },
  ): ServerInstance;
}

export interface ServerInstance {
  onerror?: (error: Error) => void;
  connect(transport: { start(): Promise<void>; close(): Promise<void> }): Promise<void>;
  setRequestHandler<T>(
    schema: RequestSchema,
    handler: (request: T) => Promise<ResponsePayload>,
  ): void;
}

export interface RequestSchema {
  readonly shape: unknown;
}

export interface ListToolsPayload {
  readonly params?: {
    readonly cursor?: string;
  };
}

export interface CallToolPayload {
  readonly params: {
    readonly name: string;
    readonly arguments?: Readonly<Record<string, unknown>>;
  };
}

export interface ResponsePayload {
  readonly [key: string]: unknown;
}

export type HttpFetchFn = (url: string | URL, init?: RequestInit) => Promise<Response>;

export interface StreamableHttpClientTransportCtor {
  new (
    url: URL,
    options: {
      readonly requestInit: { readonly headers: Readonly<Record<string, string>> };
      readonly fetch?: HttpFetchFn;
    },
  ): TransportProto;
}

export interface ProcessLifecycle {
  readonly stdin: {
    readonly on: (event: "close", listener: () => void) => void;
  };

  readonly on: (
    signal: "SIGTERM" | "SIGINT" | "SIGUSR2",
    listener: () => void,
  ) => void;

  readonly exit: (code: number) => void;
}

export interface StreamableHttpTransportProto extends TransportProto {
  readonly sessionId: string | undefined;
  onclose: (() => void) | undefined;
  handleRequest(
    req: IncomingMessage & { readonly auth?: unknown },
    res: ServerResponse,
    parsedBody?: unknown,
  ): Promise<void>;
}

export interface StreamableHttpTransportCtor {
  new (options?: {
    readonly sessionIdGenerator?: () => string;
    readonly enableDnsRebindingProtection?: boolean;
    readonly allowedHosts?: readonly string[];
  }): StreamableHttpTransportProto;
}

export interface HttpRequestWithBody extends IncomingMessage {
  readonly body?: unknown;
}

export interface HttpResponseProto extends ServerResponse {
  status(code: number): HttpResponseProto;
  json(body: Readonly<Record<string, unknown>>): void;
}

export interface ExpressAppProto {

  (req: IncomingMessage, res: ServerResponse): void;
  use(
    handler: (
      req: IncomingMessage,
      res: HttpResponseProto,
      next: () => void,
    ) => void,
  ): void;
  use(
    errorHandler: (
      err: unknown,
      req: IncomingMessage,
      res: HttpResponseProto,
      next: () => void,
    ) => void,
  ): void;
  get(
    path: string,
    handler: (
      req: IncomingMessage,
      res: HttpResponseProto,
    ) => void | Promise<void>,
  ): void;
  post(
    path: string,
    handler: (
      req: HttpRequestWithBody,
      res: HttpResponseProto,
    ) => void | Promise<void>,
  ): void;
  all(
    path: string,
    handler: (
      req: HttpRequestWithBody,
      res: HttpResponseProto,
      next: () => void,
    ) => void | Promise<void>,
  ): void;
}

export interface MountExtraRoutesFn {
  (app: ExpressAppProto): void;
}

export interface CreateMcpExpressAppFn {
  (options: { readonly allowedHosts: readonly string[] }): ExpressAppProto;
}

export interface RequestHeaders {
  readonly [header: string]: string | string[] | undefined;
}
