import {
  afterEach,
  beforeEach,
} from "vitest";
import {
  type HttpClient,
  type HttpMiddleware,
  type HttpResponse,
  type StreamingHttpResponse,
  type StubResponse,
  type StubServer,
  createRealHttpClient,
  startStubServer,
} from "@councilalerts/shared";
import {
  buildParserContext,
} from "../../../_test-hooks.js";
import type {
  ParserContext,
} from "../../../../src/parsers/registry.js";

export let stub: StubServer;

export function rewriteGranicusToStub(stubBaseUrl: string): HttpMiddleware {
  return rewriteHostToStub(stubBaseUrl, /^https:\/\/[a-z0-9-]+\.granicus\.com/);
}

export function rewriteLegistarApiToStub(stubBaseUrl: string): HttpMiddleware {
  return rewriteHostToStub(stubBaseUrl, /^https:\/\/webapi\.legistar\.com/);
}

function rewriteHostToStub(stubBaseUrl: string, origin: RegExp): HttpMiddleware {
  const rewrite = (url: string): string => url.replace(origin, stubBaseUrl);
  return (next: HttpClient): HttpClient => ({
    async get(url, options): Promise<HttpResponse> {
      return next.get(rewrite(url), options);
    },
    async post(url, options): Promise<HttpResponse> {
      return next.post(url, options);
    },
    async stream(url, options): Promise<StreamingHttpResponse> {
      return next.stream(rewrite(url), options);
    },
  });
}

export function makeStubBackedContext(
  knownKeys?: ReadonlySet<string>,
): ParserContext {
  return buildParserContext({
    httpClient: createRealHttpClient({
      middleware: [rewriteGranicusToStub(stub.url)],
    }),
    ...(knownKeys === undefined
      ? {}
      : {
        getKnownPlatformKeys: async (
          _jurisdiction: string,
          _bodySlug: string,
        ): Promise<ReadonlySet<string>> => knownKeys,
      }),
  });
}

export function okHtml(body: string): StubResponse {
  return { status: 200, body, contentType: "text/html; charset=utf-8" };
}

export function okPdf(body: string | Buffer): StubResponse {
  return { status: 200, body, contentType: "application/pdf" };
}

export function errResponse(status: number, body: string): StubResponse {
  return { status, body, contentType: "text/plain" };
}

export function toPath(productionUrl: string): string {
  const u = new URL(productionUrl);
  return u.pathname + u.search;
}

export function installGranicusStubFixture(): void {
  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });
}
