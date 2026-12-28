import { buildGranicusHost, buildPlayerClipUrl } from "@councilalerts/civic-sources";
import { parseGranicusMediaUrl } from "../granicus/media-player-parse.js";
import { loadHtml } from "../html-dom.js";
import { requireMatchGroup } from "@councilalerts/shared";

const PLAYER_CLIP_PATH = /^\/player\/clip\/([A-Za-z0-9_-]+)$/;

export function firstLinkOf(html: string): string | null {
  const href = loadHtml(html)("a[href]").first().attr("href");
  return href === undefined ? null : href.trim();
}

export function granicusClipPlayerOf(url: string): string | null {
  const parsed = parseGranicusMediaUrl(url);
  return parsed.kind === "player-landing" ? buildPlayerClipUrl(buildGranicusHost(parsed.granicusSubdomain), parsed.clipId) : null;
}

export function clipPlayerLandedOn(link: string, landed: string): string | null {
  const asked = new URL(link);
  const answered = new URL(landed);
  const clip = PLAYER_CLIP_PATH.exec(answered.pathname);
  return clip === null || answered.origin !== asked.origin ? null : buildPlayerClipUrl(asked.origin, requireMatchGroup(clip, 1));
}
