import { requireMatchGroup } from "@councilalerts/shared";

const QUESTYS_AGENDA_PUB_PATH = /\/questys_pub\/(\d+)\/Agenda_*\.html?$/;

export function parseQuestysAgendaFolderPrefix(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const match = QUESTYS_AGENDA_PUB_PATH.exec(new URL(url).pathname);
  if (match === null) return null;
  return `/questys_pub/${requireMatchGroup(match, 1)}/`;
}
