import type { LegistarEvent } from "./types.js";

export const LEGISTAR_PUBLISHED_AGENDA_STATUSES: ReadonlySet<string> =
  Object.freeze(new Set(["Final", "Final-revised"]));

export function eventHasPublishedAgenda(event: LegistarEvent): boolean {
  if (event.agendaFile !== null) return true;
  if (event.agendaLastPublishedUtc !== null) return true;
  return (
    event.agendaStatusName !== null &&
    LEGISTAR_PUBLISHED_AGENDA_STATUSES.has(event.agendaStatusName)
  );
}
