import { PlatformKeyType, requireMatchGroup } from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";

const ONBASE_PATH_PREFIX = /\/OnBaseAgendaOnline/i;
const ONBASE_NUMERIC_ID = /^\d+$/;
const ONBASE_AGENDA_FILENAME_ID = /_(\d+)_Agenda/;

export function parseOnBaseAgendaKey(url: string): PlatformKey | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (!ONBASE_PATH_PREFIX.test(parsed.pathname)) return null;
  const meetingId = parsed.searchParams.get("meetingId");
  if (meetingId !== null && ONBASE_NUMERIC_ID.test(meetingId)) {
    return Object.freeze({
      keyType: PlatformKeyType.OnbaseMtgId,
      keyValue: meetingId,
    });
  }
  const match = ONBASE_AGENDA_FILENAME_ID.exec(parsed.pathname);
  if (match === null) return null;
  return Object.freeze({
    keyType: PlatformKeyType.OnbaseMtgId,
    keyValue: requireMatchGroup(match, 1),
  });
}
