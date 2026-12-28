import { createRealHttpClient, startStubServer, type HttpClient, type HttpResponse, type StubResponse, type StubServer } from "@councilalerts/shared";

import { buildParserContext } from "../_test-hooks.js";
import type { ParserContext } from "../../src/parsers/registry.js";

export const CHANNEL = "UCMJuEbFMmHeG8RBe-m6s7JQ";

export const BROWSE = "/youtubei/v1/browse?prettyPrint=false";

export const VIDEOS = `https://www.youtube.com/channel/${CHANNEL}/videos`;

export const GRID = `${VIDEOS}.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer.contents`;

export function lockupAt(index: number): string {
  return `${GRID}[${String(index)}].richItemRenderer.content.lockupViewModel`;
}

export function ok(body: string): StubResponse {
  return { status: 200, body, contentType: "text/html" };
}

export function lockupShowing(videoId: string, title: string, bottoms: readonly (readonly string[])[]): unknown {
  const overlays = [
    { thumbnailHoverOverlayToggleActionsViewModel: {} },
    ...bottoms.map((texts) => ({ thumbnailBottomOverlayViewModel: { badges: texts.map((text) => ({ thumbnailBadgeViewModel: { text } })) } })),
  ];
  return {
    richItemRenderer: {
      content: {
        lockupViewModel: {
          contentId: videoId,
          metadata: { lockupMetadataViewModel: { title: { content: title } } },
          contentImage: { thumbnailViewModel: { overlays } },
        },
      },
    },
  };
}

export function lockup(videoId: string, title: string, badge: string): unknown {
  return lockupShowing(videoId, title, [[badge]]);
}

export function tabPage(items: readonly unknown[]): string {
  const data = { contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { title: "Home" } }, { tabRenderer: { selected: true, content: { richGridRenderer: { contents: items } } } }] } } };
  return `<script>ytcfg.set({"INNERTUBE_CLIENT_VERSION":"2.1"});</script><script>var ytInitialData = ${JSON.stringify(data)};</script>`;
}

export function nextPage(items: readonly unknown[]): string {
  return JSON.stringify({ onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: items } }] });
}

export function token(value: string): unknown {
  return { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: value } } } };
}

export interface YoutubeStub {
  readonly stub: StubServer;
  readonly context: ParserContext;
}

export async function startYoutubeStub(): Promise<YoutubeStub> {
  const stub = await startStubServer();
  const local = (url: string): string => url.replace("https://www.youtube.com", stub.url);
  const context = buildParserContext({
    httpClient: createRealHttpClient({
      middleware: [(next): HttpClient => ({
        ...next,
        get: (url, options): Promise<HttpResponse> => next.get(local(url), options),
        post: (url, options): Promise<HttpResponse> => next.post(local(url), options),
      })],
    }),
  });
  return { stub, context };
}

export function serveTabs(stub: StubServer, videos: string, browse: readonly string[] = []): void {
  stub.setResponsesByPathQueue(new Map([
    [`/channel/${CHANNEL}/videos`, [ok(videos)]],
    [`/channel/${CHANNEL}/streams`, [ok(tabPage([]))]],
    ...(browse.length === 0 ? [] : [[BROWSE, browse.map(ok)] as const]),
  ]));
}
