import { requireMatchGroup } from "@councilalerts/shared";

import {
  parseEventRecordingUrl as parseLegistarEventRecordingUrl,
} from "../legistar/recording-url.js";
import { GRANICUS_ARCHIVE_STREAM_HOST, GRANICUS_ARCHIVE_VIDEO_HOST } from "./archive-hosts.js";

interface ParsedArchiveVideoUrl {
  readonly kind: "archive-video";
  readonly granicusSubdomain: string;
  readonly videoUrl: string;
}

interface ParsedArchiveStreamUrl {
  readonly kind: "archive-stream";
  readonly granicusSubdomain: string;
  readonly streamUrl: string;
  readonly videoUrl: string;
}

interface ParsedPlayerLandingUrl {
  readonly kind: "player-landing";
  readonly granicusSubdomain: string;
  readonly viewId: number | null;
  readonly clipId: string;
}

interface ParsedUnsupportedUrl {
  readonly kind: "unsupported";
  readonly reason: string;
}

const _ARCHIVE_STREAM_URL_PATTERN: RegExp = new RegExp(
  String.raw`^https?://` +
    GRANICUS_ARCHIVE_STREAM_HOST.replace(/\./g, "\\.") +
    String.raw`/OnDemand/_definst_/mp4:archive/([a-z0-9-]+)/(\1_[A-Za-z0-9-]+\.mp4)/playlist\.m3u8(?:\?.*)?$`,
);

function _archiveVideoUrl(match: RegExpExecArray): string {
  return `https://${GRANICUS_ARCHIVE_VIDEO_HOST}/${requireMatchGroup(match, 1)}/${requireMatchGroup(match, 2)}`;
}

const _UNNAMED_ARCHIVE_STREAM_URL_PATTERN: RegExp = new RegExp(
  String.raw`^https?://` +
    GRANICUS_ARCHIVE_STREAM_HOST.replace(/\./g, "\\.") +
    String.raw`/OnDemand/_definst_/mp4:archive/[a-z0-9-]+/\.mp4/playlist\.m3u8$`,
);

const _ARCHIVE_VIDEO_URL_PATTERN: RegExp = new RegExp(
  String.raw`^https?://` +
    GRANICUS_ARCHIVE_VIDEO_HOST.replace(/\./g, "\\.") +
    String.raw`/([a-z0-9-]+)/\1_[A-Za-z0-9-]+\.mp4(?:\?.*)?$`,
);

const _SAAS_HOST_PATTERN: RegExp =
  /^https?:\/\/([a-z0-9-]+)\.granicus\.com(?:[/?#]|$)/;

const _MEDIA_PLAYER_PATH_PATTERN: RegExp = /\/MediaPlayer\.php\b/i;

const _PLAYER_CLIP_PATH_PATTERN: RegExp = /\/player\/clip\/([A-Za-z0-9_-]+)/;

const _VIDEO_URL_PATTERN: RegExp = /\bvideo_url="([^"]*)"/;

function _extractViewIdParam(url: string): number | null {
  const match = /[?&]view_id=(\d+)\b/.exec(url);
  if (match === null) return null;

  return Number.parseInt(requireMatchGroup(match, 1), 10);
}

const _VIEW_ID_PARAM_PATTERN: RegExp = /[?&]view_id=/;

function _extractClipIdParam(url: string): string | null {
  const match = /[?&]clip_id=([A-Za-z0-9_-]+)/.exec(url);
  if (match === null) return null;
  return requireMatchGroup(match, 1);
}

export function isGranicusPlayerUrl(url: string): boolean {
  return _SAAS_HOST_PATTERN.test(url) && (_MEDIA_PLAYER_PATH_PATTERN.test(url) || _PLAYER_CLIP_PATH_PATTERN.test(url));
}

export function playsSameRecording(a: string, b: string): boolean {
  if (a === b) return true;
  const first = parseGranicusMediaUrl(a);
  const second = parseGranicusMediaUrl(b);
  if (first.kind === "player-landing" && second.kind === "player-landing") {
    return first.granicusSubdomain === second.granicusSubdomain && first.clipId === second.clipId;
  }
  if (
    (first.kind === "archive-stream" || first.kind === "archive-video") &&
    (second.kind === "archive-stream" || second.kind === "archive-video")
  ) {

    return new URL(first.videoUrl).pathname === new URL(second.videoUrl).pathname;
  }
  return false;
}

export function parseGranicusMediaUrl(
  rawUrl: string,
):
  | ParsedArchiveVideoUrl
  | ParsedArchiveStreamUrl
  | ParsedPlayerLandingUrl
  | ParsedUnsupportedUrl {
  const archiveVideoMatch = _ARCHIVE_VIDEO_URL_PATTERN.exec(rawUrl);
  if (archiveVideoMatch !== null) {

    const granicusSubdomain = requireMatchGroup(archiveVideoMatch, 1);
    return Object.freeze({
      kind: "archive-video",
      granicusSubdomain,
      videoUrl: rawUrl,
    });
  }
  const archiveStreamMatch = _ARCHIVE_STREAM_URL_PATTERN.exec(rawUrl);
  if (archiveStreamMatch !== null) {

    const granicusSubdomain = requireMatchGroup(archiveStreamMatch, 1);
    return Object.freeze({
      kind: "archive-stream",
      granicusSubdomain,
      streamUrl: rawUrl,
      videoUrl: _archiveVideoUrl(archiveStreamMatch),
    });
  }

  const legistar = parseLegistarEventRecordingUrl(rawUrl);
  if (legistar !== null) {
    return Object.freeze({
      kind: "player-landing",
      granicusSubdomain: legistar.granicusSubdomain,
      viewId: null,
      clipId: legistar.clipId,
    });
  }
  const saasMatch = _SAAS_HOST_PATTERN.exec(rawUrl);
  if (saasMatch === null) {
    return Object.freeze({
      kind: "unsupported",
      reason: `not a Granicus URL: ${JSON.stringify(rawUrl)}`,
    });
  }
  const granicusSubdomain = requireMatchGroup(saasMatch, 1);
  if (!isGranicusPlayerUrl(rawUrl)) {
    return Object.freeze({
      kind: "unsupported",
      reason: `Granicus URL not a recognised media path: ${JSON.stringify(rawUrl)}`,
    });
  }
  const viewId = _extractViewIdParam(rawUrl);
  if (viewId === null && _VIEW_ID_PARAM_PATTERN.test(rawUrl)) {
    return Object.freeze({
      kind: "unsupported",
      reason:
        `Granicus media URL's view_id is not a number (only a missing view_id opens ` +
        `the clip's own player): ${JSON.stringify(rawUrl)}`,
    });
  }
  const clipIdFromQuery = _extractClipIdParam(rawUrl);
  const playerClipMatch = _PLAYER_CLIP_PATH_PATTERN.exec(rawUrl);

  const clipIdFromPath =
    playerClipMatch === null ? null : requireMatchGroup(playerClipMatch, 1);
  const clipId = clipIdFromQuery ?? clipIdFromPath;
  if (clipId === null) {
    return Object.freeze({
      kind: "unsupported",
      reason:
        `Granicus media URL missing clip_id: ${JSON.stringify(rawUrl)}`,
    });
  }
  return Object.freeze({
    kind: "player-landing",
    granicusSubdomain,
    viewId,
    clipId,
  });
}

export function extractPlayerSourceUrl(
  html: string,
  expectedSubdomain: string,
):
  | { readonly kind: "ok"; readonly url: string; readonly videoUrl: string }
  | { readonly kind: "empty-source"; readonly src: string }
  | { readonly kind: "no-source" }
  | { readonly kind: "wrong-host"; readonly src: string }
  | { readonly kind: "wrong-subdomain"; readonly src: string; readonly subdomain: string } {
  const match = _VIDEO_URL_PATTERN.exec(html);
  if (match === null) {
    return Object.freeze({ kind: "no-source" });
  }
  const src = requireMatchGroup(match, 1);
  if (src === "" || _UNNAMED_ARCHIVE_STREAM_URL_PATTERN.test(src)) {
    return Object.freeze({ kind: "empty-source", src });
  }
  const streamMatch = _ARCHIVE_STREAM_URL_PATTERN.exec(src);
  if (streamMatch === null) {
    return Object.freeze({ kind: "wrong-host", src });
  }
  const embeddedSubdomain = requireMatchGroup(streamMatch, 1);
  if (embeddedSubdomain !== expectedSubdomain) {
    return Object.freeze({
      kind: "wrong-subdomain",
      src,
      subdomain: embeddedSubdomain,
    });
  }
  return Object.freeze({
    kind: "ok",
    url: src,
    videoUrl: _archiveVideoUrl(streamMatch),
  });
}
