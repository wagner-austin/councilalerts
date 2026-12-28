import { PlatformKeyType } from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";

export function buildGranicusHost(granicusSubdomain: string): string {
  return `https://${granicusSubdomain}.granicus.com`;
}

export function buildViewPublisherUrl(
  baseUrl: string,
  viewId: number,
): string {
  return `${baseUrl}/ViewPublisher.php?view_id=${String(viewId)}`;
}

export function buildGeneratedAgendaViewerUrl(
  baseUrl: string,
  eventId: string,
  viewId: number,
): string {
  return `${baseUrl}/GeneratedAgendaViewer.php?view_id=${String(viewId)}&event_id=${eventId}`;
}

export function buildClipOnlyAgendaViewerUrl(
  baseUrl: string,
  clipId: string,
  viewId: number,
): string {
  return `${baseUrl}/AgendaViewer.php?view_id=${String(viewId)}&clip_id=${clipId}`;
}

export function buildClipPlayerUrl(
  clipId: string | null,
  viewId: number,
  granicusSubdomain: string,
): string | null {
  if (clipId === null) {
    return null;
  }
  return `${buildGranicusHost(granicusSubdomain)}/player/clip/${clipId}?view_id=${String(viewId)}`;
}

export function buildMediaPlayerUrl(
  baseUrl: string,
  viewId: number,
  clipId: string,
): string {
  return `${baseUrl}/MediaPlayer.php?view_id=${String(viewId)}&clip_id=${clipId}`;
}

export function buildPlayerClipUrl(baseUrl: string, clipId: string): string {
  return `${baseUrl}/player/clip/${clipId}`;
}

export function normalizeGranicusUrl(
  url: string,
  baseUrl: string,
): string {
  if (url.startsWith("//")) {
    return "https:" + url;
  }
  if (url.startsWith("/")) {
    return `${baseUrl}${url}`;
  }
  return url;
}

export const GOOGLE_VIEWER_PATH = "/gview";

export function googleViewerTarget(page: URL): string | null {
  return page.pathname === GOOGLE_VIEWER_PATH ? page.searchParams.get("url") : null;
}

const LEGISTAR_TRAINING_HOST = /^[a-z0-9-]+-training\.legistar1?\.com$/;

export function landsOnLegistarTraining(landing: string): boolean {
  if (landing === "") return false;
  const page = new URL(landing);
  const document = new URL(googleViewerTarget(page) ?? landing);
  return LEGISTAR_TRAINING_HOST.test(document.hostname);
}

const GRANICUS_NUMERIC_ID = /^\d+$/;

const GRANICUS_AGENDA_VIEWER_PATHS: ReadonlySet<string> = new Set([
  "/AgendaViewer.php",
  "/GeneratedAgendaViewer.php",
]);

export function parseGranicusAgendaKeys(url: string): readonly PlatformKey[] {
  if (!URL.canParse(url)) return Object.freeze([]);
  const parsed = new URL(url);
  if (!GRANICUS_AGENDA_VIEWER_PATHS.has(parsed.pathname)) {
    return Object.freeze([]);
  }
  const keys: PlatformKey[] = [];
  const eventId = parsed.searchParams.get("event_id");
  if (eventId !== null && GRANICUS_NUMERIC_ID.test(eventId)) {
    keys.push(Object.freeze({ keyType: PlatformKeyType.GranicusEventId, keyValue: eventId }));
  }
  const clipId = parsed.searchParams.get("clip_id");
  if (clipId !== null && GRANICUS_NUMERIC_ID.test(clipId)) {
    keys.push(Object.freeze({ keyType: PlatformKeyType.GranicusClipId, keyValue: clipId }));
  }
  return Object.freeze(keys);
}
