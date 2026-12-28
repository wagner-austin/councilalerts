import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRealHttpClient, startStubServer, type HttpClient, type HttpResponse, type StubServer } from "@councilalerts/shared";
import { buildParserContext } from "../_test-hooks.js";
import { extractMeetingDateFromTitle, parseYoutubeChannel } from "../../src/parsers/youtube-channel.js";
import type { ParserContext } from "../../src/parsers/registry.js";

const CHANNEL = "UCMJuEbFMmHeG8RBe-m6s7JQ";
let stub: StubServer;
let context: ParserContext;

beforeEach(async () => {
  stub = await startStubServer();
  context = buildParserContext({
    httpClient: createRealHttpClient({
      middleware: [(next): HttpClient => ({
        ...next,
        get: (url, options): Promise<HttpResponse> => next.get(url.replace("https://www.youtube.com", stub.url), options),
      })],
    }),
  });
});
afterEach(async () => { await stub.stop(); });

describe("a council in a shared YouTube channel", () => {
  it.each([
    ["City Council Meeting - November 10, 2026", "2026-11-10"],
    ["City Council Special Meeting - January 8, 2025", "2025-01-08"],
    ["Joint Council Meeting - February 29, 2024", "2024-02-29"],
    ["City Council Meeting - Nonesuch 10, 2026", ""],
    ["City Council Meeting - November 10, 2026 preview", "2026-11-10"],
  ])("reads the meeting date in %s", (title, expected) => {
    expect(extractMeetingDateFromTitle(title)).toBe(expected);
  });

  it("rejects a malformed body filter before making a network request", async () => {
    await expect(parseYoutubeChannel({ channelId: CHANNEL, titlePattern: "[" }, context))
      .rejects.toThrow(/sourceConfig.titlePattern/);
    expect(stub.recorded).toEqual([]);
  });
});
