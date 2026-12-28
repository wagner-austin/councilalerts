import { PlatformKeyType, requireMatchGroup } from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";

const LEGISTAR_AGENDA_PDF_PATH = /\/meetings\/\d{4}\/\d{1,2}\/(\d+)_A_/;

export function parseLegistarAgendaKey(url: string): PlatformKey | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (
    !parsed.hostname.endsWith(".legistar1.com") &&
    !parsed.hostname.endsWith(".legistar.com")
  ) {
    return null;
  }
  const match = LEGISTAR_AGENDA_PDF_PATH.exec(parsed.pathname);
  if (match === null) return null;
  return Object.freeze({
    keyType: PlatformKeyType.LegistarEventId,
    keyValue: requireMatchGroup(match, 1),
  });
}
