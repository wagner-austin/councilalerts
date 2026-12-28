import {
  extractIsoDates,
  OPEN_DOWNLOAD_ACCESS,
  parseYoutubeChannelSourceConfig,
  type YoutubeChannelSourceConfig,
} from "@councilalerts/civic-sources";

import type { ItemsParserFn, ParsedItem } from "./registry.js";
import { listChannel } from "./youtube-channel-tabs.js";
import { selectRecordings } from "./youtube-recording-selection.js";

const _YOUTUBE_WATCH_BASE: string = "https://www.youtube.com/watch";

export function buildYouTubeWatchUrl(videoId: string): string {
  return `${_YOUTUBE_WATCH_BASE}?v=${videoId}`;
}

export function extractMeetingDateFromTitle(title: string): string {
  const dates = extractIsoDates(title);
  return dates.length === 1 ? String(dates[0]) : "";
}

export function titleFilter(config: YoutubeChannelSourceConfig): (title: string) => boolean {
  const { titlePattern } = config;
  if (titlePattern === undefined) return () => true;
  const pattern = new RegExp(titlePattern, "i");
  return (title) => pattern.test(title);
}

export const parseYoutubeChannel: ItemsParserFn = async (sourceConfig, ctx) => {
  const config = parseYoutubeChannelSourceConfig(sourceConfig);
  const keeps = titleFilter(config);
  const videos = (await listChannel(ctx.httpClient, config.channelId)).filter((video) => keeps(video.title));
  return selectRecordings(videos, extractMeetingDateFromTitle).map((recording): ParsedItem => ({
    key: recording.video.videoId,
    title: recording.video.title,
    url: buildYouTubeWatchUrl(recording.video.videoId),
    publishedAt: "",
    metadata: { meetingDate: recording.meetingDate },
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  }));
};
