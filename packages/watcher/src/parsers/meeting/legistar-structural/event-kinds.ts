import type { MeetingType } from "@councilalerts/civic-sources";
import { readPrintedNotice } from "../../agenda-pdf/printed-notice.js";
import type { LegistarClient } from "../../../clients/legistar/client.js";
import type {
  LegistarEvent,
  LegistarEventItem,
  LegistarInSitePage,
} from "../../../clients/legistar/types.js";
import type { PrintedAgenda } from "../../agenda-pdf/printed-notice.js";

import { readLegistarAgenda } from "./agenda-outline.js";

export async function relistsListedEvent(
  event: LegistarEvent,
  printed: PrintedAgenda,
  listed: readonly LegistarEvent[],
  client: Pick<LegistarClient, "getEventItems">,
): Promise<boolean> {
  if (printed.items.length > 0 || printed.notice !== null) {
    return false;
  }
  const hour = listed.filter((e) => e.eventId !== event.eventId && e.eventDate === event.eventDate && e.eventTime === event.eventTime);
  for (const other of hour) {
    if (readLegistarAgenda(await client.getEventItems(other.eventId)).length > 0) {
      return true;
    }
  }
  return false;
}

export function detectCancelled(event: LegistarEvent): boolean {
  if (event.media !== null) return false;
  const comment = event.comment ?? "";
  if (/cancel/i.test(comment)) return true;
  const agenda = event.agendaFile ?? "";
  if (/cancellation/i.test(agenda)) return true;
  return false;
}

const CANCELLATION_FILE = /\bcancel(?:lation|aci[oó]n)\b/i;

export function postsOnlyCancellation(page: LegistarInSitePage | null): boolean {
  const files = page?.meetingFiles ?? [];
  return files.length > 0 && files.every((file) => CANCELLATION_FILE.test(file.label));
}

interface AgendaRow extends LegistarEventItem {
  readonly agendaSequence: number;
}

export function agendaRowsNotice(items: readonly LegistarEventItem[]): MeetingType | null {
  const agenda = items.filter((item): item is AgendaRow => item.agendaSequence !== null);
  const carries = (item: LegistarEventItem): boolean =>
    item.matterId !== null || (item.agendaNumber !== null && item.agendaNumber.trim() !== "");
  if (agenda.length === 0 || agenda.some(carries)) {
    return null;
  }
  const lines = [...agenda]
    .sort((a, b) => a.agendaSequence - b.agendaSequence)
    .flatMap((item) => (item.title === null ? [] : item.title.split(/\r?\n/)))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return readPrintedNotice(lines);
}

export interface SittingRows {

  readonly notice: MeetingType | null;

  readonly rows: readonly LegistarEventItem[];
}

export function sittingRows(items: readonly LegistarEventItem[]): SittingRows {
  const notice = agendaRowsNotice(items);
  if (notice === null) {
    return { notice, rows: items };
  }
  const rows = items.flatMap((item) =>
    item.agendaSequence === null && item.minutesSequence !== null ? [{ ...item, agendaSequence: item.minutesSequence }] : [],
  );
  return { notice, rows };
}
