import { MeetingPlatform } from "@councilalerts/shared";

import { buildEScribeBase, buildGranicusHost } from "@councilalerts/civic-sources";
import { parseGranicusMediaUrl } from "./granicus/media-player-parse.js";
import { parseEScribePlayerUrl } from "./escribe/media-player.js";

export interface MediaResolverBinding {
  readonly platform: MeetingPlatform.Granicus | MeetingPlatform.Escribe;

  readonly baseUrl: string;

  readonly city: string;
}

export function mediaResolverBindingForUrl(url: string): MediaResolverBinding | null {
  const granicus = parseGranicusMediaUrl(url);
  if (granicus.kind !== "unsupported") {
    return Object.freeze({
      platform: MeetingPlatform.Granicus,
      baseUrl: buildGranicusHost(granicus.granicusSubdomain),
      city: granicus.granicusSubdomain,
    });
  }
  const escribe = parseEScribePlayerUrl(url);
  if (escribe !== null) {
    return Object.freeze({ platform: MeetingPlatform.Escribe, baseUrl: buildEScribeBase(escribe.tenant), city: escribe.tenant });
  }
  return null;
}
