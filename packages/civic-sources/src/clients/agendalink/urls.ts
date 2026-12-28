import { PlatformKeyType, requireMatchGroup } from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";

const AGENDALINK_AGENDA_PATH = /\/pdfs\/agenda\/([0-9a-f]{24})\//;

export function parseAgendaLinkAgendaKey(url: string): PlatformKey | null {
  if (!URL.canParse(url)) return null;
  const match = AGENDALINK_AGENDA_PATH.exec(new URL(url).pathname);
  if (match === null) return null;
  return Object.freeze({
    keyType: PlatformKeyType.AgendaLinkAgendaId,
    keyValue: requireMatchGroup(match, 1),
  });
}
