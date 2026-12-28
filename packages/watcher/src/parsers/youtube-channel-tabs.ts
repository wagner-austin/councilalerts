import { isRecord } from "@councilalerts/shared";
import type { HttpClient } from "@councilalerts/shared";

const YOUTUBE_BASE: string = "https://www.youtube.com";

const CHANNEL_TABS: readonly string[] = Object.freeze(["videos", "streams"]);

export interface ChannelVideo {

  readonly videoId: string;

  readonly title: string;

  readonly durationSeconds: number | null;
}

export interface TabPage {
  readonly videos: readonly ChannelVideo[];
  readonly next: string | null;
}

interface JsonAt {
  readonly value: unknown;
  readonly path: string;
}

function child(node: JsonAt, ...keys: readonly string[]): JsonAt {
  return keys.reduce<JsonAt>((at, key) => {
    if (!isRecord(at.value) || !(key in at.value)) {
      throw new Error(`YOUTUBE_TAB_UNREADABLE: ${at.path} has no ${key}`);
    }
    return { value: at.value[key], path: `${at.path}.${key}` };
  }, node);
}

function entries(node: JsonAt, ...keys: readonly string[]): readonly JsonAt[] {
  const at = child(node, ...keys);
  if (!Array.isArray(at.value)) {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${at.path} is not a list`);
  }
  return at.value.map((value: unknown, index) => ({ value, path: `${at.path}[${String(index)}]` }));
}

function text(node: JsonAt, ...keys: readonly string[]): string {
  const at = child(node, ...keys);
  if (typeof at.value !== "string") {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${at.path} is not text`);
  }
  return at.value;
}

function kinds(node: JsonAt): readonly string[] {
  if (!isRecord(node.value)) {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${node.path} is not an object`);
  }
  return Object.keys(node.value);
}

function durationSeconds(badge: string): number | null {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(badge);
  if (match === null) return null;
  const [, hours, minutes, seconds] = match;
  return (hours === undefined ? 0 : Number(hours) * 3600) + Number(minutes) * 60 + Number(seconds);
}

function readLockup(lockup: JsonAt): ChannelVideo {
  const overlays = entries(lockup, "contentImage", "thumbnailViewModel", "overlays");
  const bottoms = overlays.filter((overlay) => kinds(overlay).includes("thumbnailBottomOverlayViewModel"));
  const [bottom] = bottoms;
  if (bottom === undefined || bottoms.length > 1) {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${lockup.path} shows ${String(bottoms.length)} bottom overlays, not 1`);
  }
  const badges = entries(bottom, "thumbnailBottomOverlayViewModel", "badges");
  const [badge] = badges;
  if (badge === undefined || badges.length > 1) {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${lockup.path} shows ${String(badges.length)} badges, not 1`);
  }
  return {
    videoId: text(lockup, "contentId"),
    title: text(lockup, "metadata", "lockupMetadataViewModel", "title", "content"),
    durationSeconds: durationSeconds(text(badge, "thumbnailBadgeViewModel", "text")),
  };
}

function readItems(items: readonly JsonAt[]): TabPage {
  const videos: ChannelVideo[] = [];
  let next: string | null = null;
  for (const item of items) {
    const kind = kinds(item);
    if (kind.includes("richItemRenderer")) {
      videos.push(readLockup(child(item, "richItemRenderer", "content", "lockupViewModel")));
    } else if (kind.includes("continuationItemRenderer")) {
      next = text(item, "continuationItemRenderer", "continuationEndpoint", "continuationCommand", "token");
    } else {
      throw new Error(`YOUTUBE_TAB_ITEM_UNKNOWN: ${item.path} is ${JSON.stringify(kind)}`);
    }
  }
  return { videos, next };
}

export function readTabPage(html: string, url: string): { readonly clientVersion: string; readonly page: TabPage } {
  const embedded = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  const version = /"INNERTUBE_CLIENT_VERSION":"([^"]+)"/.exec(html);
  if (embedded === null || version === null) {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${url} embeds no ytInitialData or client version`);
  }
  const data: JsonAt = { value: JSON.parse(String(embedded[1])), path: url };

  const selected = entries(data, "contents", "twoColumnBrowseResultsRenderer", "tabs")
    .filter((tab) => kinds(tab).includes("tabRenderer"))
    .map((tab) => child(tab, "tabRenderer"))
    .find((tab) => kinds(tab).includes("selected") && child(tab, "selected").value === true);
  if (selected === undefined) {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${url} selects no tab`);
  }
  return { clientVersion: String(version[1]), page: readItems(entries(selected, "content", "richGridRenderer", "contents")) };
}

function readContinuation(answer: JsonAt): TabPage {
  const pages = entries(answer, "onResponseReceivedActions")
    .filter((action) => kinds(action).includes("appendContinuationItemsAction"))
    .map((action) => readItems(entries(action, "appendContinuationItemsAction", "continuationItems")));
  const [page] = pages;
  if (page === undefined || pages.length > 1) {
    throw new Error(`YOUTUBE_TAB_UNREADABLE: ${answer.path} appends ${String(pages.length)} item lists, not 1`);
  }
  return page;
}

function addPage(listed: Map<string, string>, ordered: ChannelVideo[], videos: readonly ChannelVideo[], page: string): void {
  for (const video of videos) {
    const first = listed.get(video.videoId);
    if (first !== undefined) {
      throw new Error(`YOUTUBE_TAB_VIDEO_REPEATED: ${video.videoId} is listed at ${page} after ${first}`);
    }
    listed.set(video.videoId, page);
    ordered.push(video);
  }
}

export async function listChannel(http: HttpClient, channelId: string): Promise<readonly ChannelVideo[]> {
  const listed = new Map<string, string>();
  const ordered: ChannelVideo[] = [];
  for (const tab of CHANNEL_TABS) {
    const url = `${YOUTUBE_BASE}/channel/${channelId}/${tab}`;
    const response = await http.get(url, { headers: { "Accept-Language": "en-US" } });
    if (response.status !== 200) {
      throw new Error(`YOUTUBE_TAB_FETCH_FAILED: HTTP ${String(response.status)} for ${url}`);
    }
    const first = readTabPage(response.body, url);
    addPage(listed, ordered, first.page.videos, `${url} page 1`);
    let next = first.page.next;
    for (let number = 2; next !== null; number += 1) {
      const browse = `${YOUTUBE_BASE}/youtubei/v1/browse?prettyPrint=false`;
      const answer = await http.post(browse, {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ context: { client: { clientName: "WEB", clientVersion: first.clientVersion, hl: "en" } }, continuation: next }),
      });
      if (answer.status !== 200) {
        throw new Error(`YOUTUBE_TAB_FETCH_FAILED: HTTP ${String(answer.status)} for ${browse} (${url})`);
      }
      const page = readContinuation({ value: JSON.parse(answer.body), path: `${url} page ${String(number)}` });
      if (page.next !== null && page.videos.length === 0) {
        throw new Error(`YOUTUBE_TAB_CONTINUATION_LOOP: ${url} page ${String(number)} lists no video and names another page`);
      }
      addPage(listed, ordered, page.videos, `${url} page ${String(number)}`);
      next = page.next;
    }
  }
  return ordered;
}
