import { recordingSitting } from "@councilalerts/civic-sources";

import type { ChannelVideo } from "./youtube-channel-tabs.js";

export interface ChosenRecording {
  readonly video: ChannelVideo;
  readonly meetingDate: string;
}

const COMPLETE = /\b(?:complete|full)\b/i;

const PART = /\bpart (?:\d|one|two|three)\b|_part\b|\b(?:1st|2nd|first|second) half\b|\bcontinued\b/i;

const FLAWED = /\bwith errors\b|\boriginal live feed\b|\breconnect\b/i;

function rank(video: ChannelVideo): readonly [number, number] | null {
  if (PART.test(video.title) && !COMPLETE.test(video.title)) return null;
  const tier = FLAWED.test(video.title) ? 2 : COMPLETE.test(video.title) ? 0 : 1;
  return [tier, -(video.durationSeconds ?? 0)];
}

export function selectRecordings(videos: readonly ChannelVideo[], dateOf: (title: string) => string): readonly ChosenRecording[] {
  const sittings = new Map<string, { readonly meetingDate: string; readonly videos: ChannelVideo[] }>();
  for (const video of videos) {
    const meetingDate = dateOf(video.title);
    if (meetingDate === "") continue;
    const key = `${meetingDate} ${recordingSitting(video.title)}`;
    const sitting = sittings.get(key) ?? { meetingDate, videos: [] };
    sitting.videos.push(video);
    sittings.set(key, sitting);
  }
  const chosen: ChosenRecording[] = [];
  for (const { meetingDate, videos: group } of sittings.values()) {
    const ranked = group.flatMap((video) => {
      const r = rank(video);
      return r === null ? [] : [{ video, r }];
    });

    if (ranked.length < group.length && !group.some((video) => COMPLETE.test(video.title))) continue;
    const best = ranked.reduce((kept, next) => (next.r[0] - kept.r[0] || next.r[1] - kept.r[1]) < 0 ? next : kept);
    chosen.push({ video: best.video, meetingDate });
  }
  return chosen;
}
