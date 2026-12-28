import type { HttpClient, HttpResponse } from "@councilalerts/shared";
import { MeetingPlatform } from "@councilalerts/shared";
import type { AudioMediaResolution } from "../platform-media-resolver.js";
import {
  OPEN_DOWNLOAD_ACCESS,
  buildMediaPlayerUrl,
  buildPlayerClipUrl,
  MediaUnavailableReason,
} from "@councilalerts/civic-sources";
import { GRANICUS_ARCHIVE_STREAM_HOST } from "./archive-hosts.js";
import { extractPlayerSourceUrl, parseGranicusMediaUrl } from "./media-player-parse.js";
import { UpstreamMediaUnavailableError } from "../media-unavailable.js";

import { provesPageAbsent } from "../page-absent.js";

const _PERMISSION_DENIED_PANE_PATH = "/panes/permissiondenied.php";

function landsOnPermissionDenied(response: HttpResponse): boolean {
  return response.status === 403 && new URL(response.url).pathname.toLowerCase() === _PERMISSION_DENIED_PANE_PATH;
}

export interface GranicusMediaPlayerClient {
  readonly platform: MeetingPlatform.Granicus;
  readonly city: string;

  readonly resolveMediaUrl: (rawUrl: string) => Promise<AudioMediaResolution>;
}

export function createRealMediaPlayerClient(
  client: HttpClient,
  baseUrl: string,
  granicusSubdomain: string,
): GranicusMediaPlayerClient {
  const resolveMediaUrl = async (
    rawUrl: string,
  ): Promise<AudioMediaResolution> => {
    const parsed = parseGranicusMediaUrl(rawUrl);
    if (parsed.kind === "unsupported") {
      throw new Error(
        `GranicusMediaPlayerClient.resolveMediaUrl: ${parsed.reason}`,
      );
    }
    if (parsed.granicusSubdomain !== granicusSubdomain) {
      throw new Error(
        `GranicusMediaPlayerClient.resolveMediaUrl: input URL subdomain ` +
          `${JSON.stringify(parsed.granicusSubdomain)} does not match the ` +
          `resolver's bound subdomain ${JSON.stringify(granicusSubdomain)} ` +
          `(rawUrl=${JSON.stringify(rawUrl)}); cross-tenant routing is a ` +
          `caller bug`,
      );
    }
    if (parsed.kind === "archive-video") {
      return Object.freeze({
        kind: "audio",
        url: parsed.videoUrl,
        access: OPEN_DOWNLOAD_ACCESS,
      });
    }
    if (parsed.kind === "archive-stream") {
      return Object.freeze({
        kind: "audio",
        url: parsed.videoUrl,
        access: OPEN_DOWNLOAD_ACCESS,
      });
    }
    const viewlessUrl = buildPlayerClipUrl(baseUrl, parsed.clipId);
    const viewUrl =
      parsed.viewId === null
        ? viewlessUrl
        : buildMediaPlayerUrl(baseUrl, parsed.viewId, parsed.clipId);
    const viewResponse = await client.get(viewUrl);

    const askedViewless = viewUrl !== viewlessUrl && landsOnPermissionDenied(viewResponse);
    const mediaPlayerUrl = askedViewless ? viewlessUrl : viewUrl;
    const response = askedViewless ? await client.get(viewlessUrl) : viewResponse;
    if (response.status !== 200) {

      if (provesPageAbsent(response.status)) {
        throw new UpstreamMediaUnavailableError(
          `GranicusMediaPlayerClient.resolveMediaUrl: MediaPlayer fetch returned ` +
            `HTTP ${String(response.status)} for ${JSON.stringify(mediaPlayerUrl)} ` +
            `while resolving clip_id=${parsed.clipId}; Granicus has no player ` +
            `page for this clip and a retry cannot change that`,
          MediaUnavailableReason.PlayerPageAbsent,
          response.status,
          parsed.clipId,
          mediaPlayerUrl,
        );
      }

      if (landsOnPermissionDenied(response)) {
        throw new UpstreamMediaUnavailableError(
          `GranicusMediaPlayerClient.resolveMediaUrl: clip_id=${parsed.clipId} ` +
            `player page ${JSON.stringify(mediaPlayerUrl)} landed HTTP 403 on ` +
            `${JSON.stringify(response.url)}${askedViewless ? `, as ${JSON.stringify(viewUrl)} did` : ""}; ` +
            `Granicus publishes this clip in no public view`,
          MediaUnavailableReason.PlayerPermissionDenied,
          response.status,
          parsed.clipId,
          mediaPlayerUrl,
        );
      }

      throw new Error(
        `GranicusMediaPlayerClient.resolveMediaUrl: MediaPlayer fetch returned ` +
          `HTTP ${String(response.status)} for ${JSON.stringify(mediaPlayerUrl)} ` +
          `while resolving clip_id=${parsed.clipId}`,
      );
    }
    const extracted = extractPlayerSourceUrl(response.body, granicusSubdomain);
    if (extracted.kind === "no-source") {
      throw new Error(
        `GranicusMediaPlayerClient.resolveMediaUrl: clip_id=${parsed.clipId} ` +
          `player page carries no video_url (shape regression — re-probe ` +
          `MediaPlayer.php template against current Granicus deploy); ` +
          `fetched ${JSON.stringify(response.url)}`,
      );
    }
    if (extracted.kind === "empty-source") {
      throw new UpstreamMediaUnavailableError(
        `GranicusMediaPlayerClient.resolveMediaUrl: clip_id=${parsed.clipId} ` +
          `player page video_url=${JSON.stringify(extracted.src)} names no recording — Granicus has no archived ` +
          `stream for this clip (encoder incomplete, stream aged off, or ` +
          `takedown); transcription cannot proceed against ` +
          `${JSON.stringify(response.url)}`,
        MediaUnavailableReason.NoArchivedStream,
        response.status,
        parsed.clipId,
        response.url,
      );
    }
    if (extracted.kind === "wrong-host") {
      throw new Error(
        `GranicusMediaPlayerClient.resolveMediaUrl: clip_id=${parsed.clipId} ` +
          `player page video_url points at unexpected host ` +
          `${JSON.stringify(extracted.src)} (expected ` +
          `${GRANICUS_ARCHIVE_STREAM_HOST} HLS playlist); ` +
          `re-probe MediaPlayer.php template`,
      );
    }
    if (extracted.kind === "wrong-subdomain") {
      throw new Error(
        `GranicusMediaPlayerClient.resolveMediaUrl: clip_id=${parsed.clipId} ` +
          `player page video_url embeds tenant subdomain ` +
          `${JSON.stringify(extracted.subdomain)} which does not match the ` +
          `resolver's bound subdomain ${JSON.stringify(granicusSubdomain)} — ` +
          `Granicus served cross-tenant content (caller bug or upstream ` +
          `data corruption); src=${JSON.stringify(extracted.src)}`,
      );
    }
    return Object.freeze({
      kind: "audio",
      url: extracted.videoUrl,
      access: OPEN_DOWNLOAD_ACCESS,
    });
  };
  return Object.freeze({
    platform: MeetingPlatform.Granicus,
    city: granicusSubdomain,
    resolveMediaUrl,
  });
}
