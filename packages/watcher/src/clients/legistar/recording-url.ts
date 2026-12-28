import { requireMatchGroup } from "@councilalerts/shared";

const _EVENT_RECORDING_PATH = "Video.aspx";

const _EVENT_RECORDING_MODE = "Granicus";

const _IN_SITE_HOST_PATTERN: RegExp = /^([a-z0-9-]+)\.legistar\.com$/;

export function buildEventRecordingUrl(inSiteUrl: string, media: string | null): string | null {
  if (media === null) return null;
  return `${new URL(inSiteUrl).origin}/${_EVENT_RECORDING_PATH}?Mode=${_EVENT_RECORDING_MODE}&ID1=${encodeURIComponent(media)}&Mode2=Video`;
}

const _CLIP_ID_PATTERN: RegExp = /^[A-Za-z0-9_-]+$/;

export interface LegistarRecordingClip {

  readonly granicusSubdomain: string;
  readonly clipId: string;
}

export function parseEventRecordingUrl(url: string): LegistarRecordingClip | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  const host = _IN_SITE_HOST_PATTERN.exec(parsed.hostname);
  if (host === null || parsed.pathname !== `/${_EVENT_RECORDING_PATH}`) return null;
  const clipId = parsed.searchParams.get("ID1");
  if (parsed.searchParams.get("Mode") !== _EVENT_RECORDING_MODE || clipId === null || !_CLIP_ID_PATTERN.test(clipId)) {
    return null;
  }
  return Object.freeze({ granicusSubdomain: requireMatchGroup(host, 1), clipId });
}
