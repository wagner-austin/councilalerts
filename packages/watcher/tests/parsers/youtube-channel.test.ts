import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { extractMeetingDateFromTitle, parseYoutubeChannel } from "../../src/parsers/youtube-channel.js";
import type { ParserContext } from "../../src/parsers/registry.js";
import {
  createRealHttpClient,
  startStubServer,
  type HttpClient,
  type HttpMiddleware,
  type HttpResponse,
  type StreamingHttpResponse,
  type StubServer,
} from "@councilalerts/shared";
import { buildParserContext } from "../_test-hooks.js";

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

function rewriteYouTubeToStub(stubBaseUrl: string): HttpMiddleware {
  const rewrite = (url: string): string =>
    url.replace(/^https:\/\/www\.youtube\.com/, stubBaseUrl);
  return (next: HttpClient): HttpClient => ({
    async get(url, options): Promise<HttpResponse> {
      return next.get(rewrite(url), options);
    },
    async post(url, options): Promise<HttpResponse> {
      return next.post(rewrite(url), options);
    },
    async stream(url, options): Promise<StreamingHttpResponse> {
      return next.stream(rewrite(url), options);
    },
  });
}

function buildStubBackedCtx(): ParserContext {
  return buildParserContext({
    httpClient: createRealHttpClient({
      middleware: [rewriteYouTubeToStub(stub.url)],
    }),
  });
}

describe("extractMeetingDateFromTitle", () => {
  it("extracts ISO date from modern YYYY-MM-DD: prefix", () => {
    expect(
      extractMeetingDateFromTitle(
        "2026-05-26: City of Garden Grove City Council Meeting",
      ),
    ).toBe("2026-05-26");
  });

  it("flips legacy MM-DD-YYYY: prefix into ISO order", () => {
    expect(
      extractMeetingDateFromTitle("12-23-2014: Garden Grove City Council"),
    ).toBe("2014-12-23");
  });

  it("returns empty string when neither pattern matches", () => {
    expect(extractMeetingDateFromTitle("Random title with no date")).toBe("");
  });

  it("returns empty string when the date is malformed (year not 4 digits)", () => {
    expect(extractMeetingDateFromTitle("226-05-26: Bad year")).toBe("");
  });

  it("prefers modern pattern over legacy when both could superficially match", () => {

    expect(extractMeetingDateFromTitle("2014-05-26: Tied case")).toBe(
      "2014-05-26",
    );
  });
});

describe("parseYoutubeChannel", () => {
  it("propagates a missing-channelId error from buildChannelFeedUrl", async () => {
    await expect(
      parseYoutubeChannel({}, buildStubBackedCtx()),
    ).rejects.toThrow(/channelId/);
    expect(stub.recorded).toHaveLength(0);
  });
});
