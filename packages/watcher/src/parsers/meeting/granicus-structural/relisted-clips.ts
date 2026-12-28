import { GRANICUS_PLACEHOLDER_EVENT_ID } from "../../../clients/granicus/constants.js";
import type { MeetingListEntry } from "../../../clients/granicus/meeting-list-walker.js";

const EVENT_AGENDA_PAGE: string = "/GeneratedAgendaViewer.php";

export interface AgendaLandingReader {
  (agendaUrl: string): Promise<string>;
}

interface Posting {
  readonly entry: MeetingListEntry;
  readonly landing: string;
}

function isEventPage(landing: string): boolean {
  const page = new URL(landing);
  const eventId = page.searchParams.get("event_id");
  return page.pathname === EVENT_AGENDA_PAGE && eventId !== null && eventId !== GRANICUS_PLACEHOLDER_EVENT_ID;
}

function relists(later: Posting, earlier: Posting): boolean {
  if (later.landing !== earlier.landing) return false;
  if (isEventPage(later.landing)) return true;
  return later.entry.recordingMinutes === 0 && (earlier.entry.recordingMinutes ?? 0) > 0;
}

function sittingOf(entry: MeetingListEntry): string {
  return `${entry.date}|${entry.name.trim().toUpperCase()}`;
}

function postingOrder(entry: MeetingListEntry): number {
  return entry.clipId === null ? Number.MAX_SAFE_INTEGER : Number(entry.clipId);
}

async function relistedIn(pair: readonly MeetingListEntry[], landingOf: AgendaLandingReader): Promise<readonly MeetingListEntry[]> {
  const kept: Posting[] = [];
  const relisted: MeetingListEntry[] = [];

  for (const entry of [...pair].sort((a, b) => postingOrder(a) - postingOrder(b))) {
    const landing = entry.agendaUrl === null ? "" : await landingOf(entry.agendaUrl);
    if (landing === "") continue;
    const posting = { entry, landing };
    if (kept.some((earlier) => relists(posting, earlier))) relisted.push(entry);
    else kept.push(posting);
  }
  return relisted;
}

export async function withoutRelistedClips(
  entries: readonly MeetingListEntry[],
  landingOf: AgendaLandingReader,
): Promise<readonly MeetingListEntry[]> {
  const sittings = new Map<string, MeetingListEntry[]>();
  for (const entry of entries) {
    sittings.set(sittingOf(entry), [...(sittings.get(sittingOf(entry)) ?? []), entry]);
  }
  const relisted = new Set<MeetingListEntry>();
  for (const rows of sittings.values()) {
    if (rows.length < 2) continue;
    for (const entry of await relistedIn(rows, landingOf)) relisted.add(entry);
  }
  return entries.filter((entry) => !relisted.has(entry));
}
