import { getMediaResolverFactory } from "../../clients/platform-media-resolver.js";
import { mediaResolverBindingForUrl } from "../../clients/media-resolver-binding.js";
import type { PlatformMediaResolver } from "../../clients/platform-media-resolver.js";
import type { HttpClient } from "@councilalerts/shared";

export function resolverForUrl(url: string, httpClient: HttpClient): PlatformMediaResolver | null {
  const binding = mediaResolverBindingForUrl(url);
  return binding === null ? null : getMediaResolverFactory(binding.platform)(httpClient, binding.baseUrl, binding.city);
}
