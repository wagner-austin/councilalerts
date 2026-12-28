import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { StubServer } from "@councilalerts/shared";

import { listChannel } from "../../src/parsers/youtube-channel-tabs.js";
import type { ParserContext } from "../../src/parsers/registry.js";
import { BROWSE, CHANNEL, GRID, VIDEOS, lockup, lockupAt, nextPage, serveTabs, startYoutubeStub, tabPage, token } from "./_youtube-pages.js";

let stub: StubServer;
let context: ParserContext;

beforeEach(async () => {
  ({ stub, context } = await startYoutubeStub());
});
afterEach(async () => { await stub.stop(); });

describe("reading a video's length", () => {
  it.each([
    ["33:16", 1996],
    ["4:47:30", 17250],
    ["10:02:03", 36123],
    ["0:20", 20],
    ["UPCOMING", null],
    ["12:345", null],
    ["112:34", null],
    ["x1:23", null],
  ])("reads the badge %s as %s seconds", async (badge, seconds) => {
    serveTabs(stub, tabPage([lockup("aaaaaaaaaaa", "City Council Meeting - May 5, 2026", badge)]));
    expect(await listChannel(context.httpClient, CHANNEL)).toEqual([
      { videoId: "aaaaaaaaaaa", title: "City Council Meeting - May 5, 2026", durationSeconds: seconds },
    ]);
  });
});

describe("walking a tab", () => {
  it("asks for English pages and posts each token as JSON", async () => {
    serveTabs(stub, tabPage([lockup("aaaaaaaaaaa", "A", "1:00"), token("T1")]), [nextPage([lockup("bbbbbbbbbbb", "B", "1:00")])]);
    await listChannel(context.httpClient, CHANNEL);
    expect(stub.recorded.map((request) => [request.method, request.method === "GET" ? request.headers["accept-language"] : request.headers["content-type"]])).toEqual([
      ["GET", "en-US"], ["POST", "application/json"], ["GET", "en-US"],
    ]);
  });

  it("reads the tab marked selected true, past one marked selected false", async () => {
    const page = tabPage([lockup("aaaaaaaaaaa", "A", "1:00")]).replace('{"title":"Home"}', '{"title":"Home","selected":false}');
    expect(page).toContain('{"tabRenderer":{"title":"Home","selected":false}}');
    serveTabs(stub, page);
    expect((await listChannel(context.httpClient, CHANNEL)).map((video) => video.videoId)).toEqual(["aaaaaaaaaaa"]);
  });

  it("ends at a last page that lists no video and names no next page", async () => {
    serveTabs(stub, tabPage([lockup("aaaaaaaaaaa", "A", "1:00"), token("T1")]), [nextPage([])]);
    expect((await listChannel(context.httpClient, CHANNEL)).map((video) => video.videoId)).toEqual(["aaaaaaaaaaa"]);
  });
});

describe("a page step the reader cannot read", () => {
  const titled = (content: unknown): unknown => ({
    richItemRenderer: {
      content: {
        lockupViewModel: {
          contentId: "x",
          metadata: { lockupMetadataViewModel: { title: { content } } },
          contentImage: { thumbnailViewModel: { overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: "1:00" } }] } }] } },
        },
      },
    },
  });

  it.each([
    ["a lockup whose thumbnail is null", tabPage([{ richItemRenderer: { content: { lockupViewModel: { contentImage: null } } } }]), `YOUTUBE_TAB_UNREADABLE: ${lockupAt(0)}.contentImage has no thumbnailViewModel`],
    ["a grid entry that is not an object", tabPage(["loose text"]), `YOUTUBE_TAB_UNREADABLE: ${GRID}[0] is not an object`],
    ["a title that is not text", tabPage([titled(7)]), `YOUTUBE_TAB_UNREADABLE: ${lockupAt(0)}.metadata.lockupMetadataViewModel.title.content is not text`],
    ["a page that selects no tab", tabPage([]).replace('"selected":true,', ""), `YOUTUBE_TAB_UNREADABLE: ${VIDEOS} selects no tab`],
  ])("refuses %s", async (_name, page, refusal) => {
    serveTabs(stub, page);
    await expect(listChannel(context.httpClient, CHANNEL)).rejects.toThrow(new Error(refusal));
  });

  it("refuses a continuation answer that appends two item lists", async () => {
    const twice = JSON.stringify({ onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: [] } }, { appendContinuationItemsAction: { continuationItems: [] } }] });
    serveTabs(stub, tabPage([lockup("aaaaaaaaaaa", "A", "1:00"), token("T1")]), [twice]);
    await expect(listChannel(context.httpClient, CHANNEL)).rejects.toThrow(
      new Error(`YOUTUBE_TAB_UNREADABLE: ${VIDEOS} page 2 appends 2 item lists, not 1`),
    );
  });

  it("refuses a continuation answer with no actions, naming its page", async () => {
    serveTabs(stub, tabPage([lockup("aaaaaaaaaaa", "A", "1:00"), token("T1")]), ["{}"]);
    await expect(listChannel(context.httpClient, CHANNEL)).rejects.toThrow(
      new Error(`YOUTUBE_TAB_UNREADABLE: ${VIDEOS} page 2 has no onResponseReceivedActions`),
    );
    expect(stub.recorded.filter((request) => request.path === BROWSE)).toHaveLength(1);
  });
});
