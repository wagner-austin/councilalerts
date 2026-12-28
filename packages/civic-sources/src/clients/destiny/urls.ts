import { requireMatchGroup } from "@councilalerts/shared";

const DESTINY_BASE = "https://public.destinyhosted.com";

export function buildDestinyBase(): string {
  return DESTINY_BASE;
}

export function buildDestinyListingUrl(
  base: string,
  agencyId: string,
  meetingType: string,
  period: { readonly year: number; readonly month: number } | null,
): string {
  const url = new URL(`${base}/agenda_publish.cfm`);
  url.searchParams.set("id", agencyId);
  url.searchParams.set("mt", meetingType);
  if (period !== null) {
    url.searchParams.set("get_month", String(period.month));
    url.searchParams.set("get_year", String(period.year));
  }
  return url.toString();
}

const DESTINY_FOLDER_PATH = /^\/([a-z]+docs\/[^/]+\/[^/]+\/[^/]+\/)/;

export function parseDestinyAgendaFolderPrefix(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (parsed.hostname !== new URL(DESTINY_BASE).hostname) return null;
  const match = DESTINY_FOLDER_PATH.exec(parsed.pathname);
  if (match === null) return null;
  return `/${requireMatchGroup(match, 1)}`;
}
