import { requireNumber, requireString } from "@councilalerts/shared";

export interface RawMtgAgendaItemRow {
  readonly id: unknown;
  readonly meeting_id: unknown;
  readonly number: unknown;
  readonly title: unknown;
  readonly section: unknown;
  readonly action: unknown;
  readonly description: unknown;
  readonly position: unknown;
}

export interface MtgAgendaItem {
  readonly id: number;
  readonly meetingId: number;
  readonly number: string;
  readonly title: string;
  readonly section: string | null;
  readonly action: string | null;
  readonly description: string | null;

  readonly position: number;
}

export function decodeMtgAgendaItem(row: RawMtgAgendaItemRow): MtgAgendaItem {
  return {
    id: requireNumber(row.id, "mtg_agenda_items.id"),
    meetingId: requireNumber(row.meeting_id, "mtg_agenda_items.meeting_id"),
    number: requireString(row.number, "mtg_agenda_items.number"),
    title: requireString(row.title, "mtg_agenda_items.title"),
    section: row.section === null
      ? null
      : requireString(row.section, "mtg_agenda_items.section"),
    action: row.action === null
      ? null
      : requireString(row.action, "mtg_agenda_items.action"),
    description: row.description === null
      ? null
      : requireString(row.description, "mtg_agenda_items.description"),
    position: requireNumber(row.position, "mtg_agenda_items.position"),
  };
}
