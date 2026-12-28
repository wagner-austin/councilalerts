import { MeetingPlatform } from "@councilalerts/shared";

import {
  createRealMediaPlayerClient as createRealGranicusMediaPlayerClient,
} from "./granicus/media-player.js";
import { createRealEScribeMediaPlayerClient } from "./escribe/media-player.js";
import type { DownloadAccessHeaders, DownloadAccessOpen } from "@councilalerts/civic-sources";
import type { HttpClient } from "@councilalerts/shared";

export interface AudioMediaResolution {
  readonly kind: "audio";
  readonly url: string;
  readonly access: DownloadAccessOpen | DownloadAccessHeaders;
}

export const TRANSCRIBABLE_PLATFORMS: readonly (
  | MeetingPlatform.Granicus
  | MeetingPlatform.Escribe
)[] = Object.freeze([MeetingPlatform.Granicus, MeetingPlatform.Escribe]);

export function isTranscribablePlatform(
  value: MeetingPlatform,
): value is MeetingPlatform.Granicus | MeetingPlatform.Escribe {
  return TRANSCRIBABLE_PLATFORMS.some((p) => p === value);
}

export interface PlatformMediaResolver {
  readonly platform: MeetingPlatform.Granicus | MeetingPlatform.Escribe;
  readonly city: string;
  readonly resolveMediaUrl: (rawUrl: string) => Promise<AudioMediaResolution>;
}

export interface MediaResolverFactory {
  (
    client: HttpClient,
    baseUrl: string,
    city: string,
  ): PlatformMediaResolver;
}

export const MEDIA_RESOLVER_FACTORIES: Readonly<
  Record<MeetingPlatform.Granicus | MeetingPlatform.Escribe, MediaResolverFactory>
> = Object.freeze({
  [MeetingPlatform.Granicus]: createRealGranicusMediaPlayerClient,
  [MeetingPlatform.Escribe]: createRealEScribeMediaPlayerClient,
});

export function getMediaResolverFactory(
  platform: MeetingPlatform,
): MediaResolverFactory {
  if (!isTranscribablePlatform(platform)) {
    throw new Error(
      `No media resolver registered for platform ${JSON.stringify(platform)}; ` +
        `transcribable platforms are: ${TRANSCRIBABLE_PLATFORMS.join(", ")}`,
    );
  }
  return MEDIA_RESOLVER_FACTORIES[platform];
}
