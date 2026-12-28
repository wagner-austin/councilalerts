import type { OnBaseSearchPageMeeting } from "../../../clients/onbase/search-page.js";
import type { OnBaseMeetingRaw } from "./pure-helpers.js";

export function mergeMeetingSources(
  spaMeetings: readonly OnBaseMeetingRaw[],
  obpaMeetings: readonly OnBaseMeetingRaw[],
): readonly OnBaseMeetingRaw[] {
  const spaDates = new Set(spaMeetings.map((m) => m.meetingDate));
  const merged: OnBaseMeetingRaw[] = [...spaMeetings];
  for (const obpa of obpaMeetings) {
    if (!spaDates.has(obpa.meetingDate)) {
      merged.push(obpa);
    }
  }
  merged.sort((a, b) => a.meetingDate.localeCompare(b.meetingDate));
  return Object.freeze(merged);
}

export function matchingPrefix(
  meetingTypeName: string,
  prefixes: readonly string[],
): string | undefined {
  return prefixes.find((p) => meetingTypeName.startsWith(p));
}

export function checkPrefixMatchedZeroMeetings(
  prefixes: readonly string[],
  instanceCode: string,
  upstreamMeetings: readonly OnBaseSearchPageMeeting[],
  filteredMeetings: readonly OnBaseSearchPageMeeting[],
): string | null {
  if (upstreamMeetings.length === 0) {
    return null;
  }
  const url = `/OnBaseAgendaOnline${instanceCode.toUpperCase()}/Meetings/Search`;
  const samples = upstreamMeetings
    .slice(0, 5)
    .map((m) => JSON.stringify(m.meetingTypeName))
    .join(", ");

  if (filteredMeetings.length === 0) {
    const msg = `OnBase structural parser: meetingTypeNamePrefixes=${JSON.stringify(prefixes)} matched 0 of ${String(upstreamMeetings.length)} meetings on ${url} — likely misconfigured (operator typo OR server contract drift). Sample MeetingTypeName values returned: ${samples}`;
    console.warn(msg);
    return msg;
  }

  const dead = prefixes.filter(
    (p) => !upstreamMeetings.some((m) => m.meetingTypeName.startsWith(p)),
  );
  if (dead.length > 0) {
    const msg = `OnBase structural parser: declared prefix(es) ${JSON.stringify(dead)} matched 0 of ${String(upstreamMeetings.length)} meetings on ${url}, though other declared prefixes did match — a renamed body or a stale entry. Sample MeetingTypeName values returned: ${samples}`;
    console.warn(msg);
    return msg;
  }
  return null;
}

export function projectSearchPageMeetingToRaw(
  m: OnBaseSearchPageMeeting,
  baseUrl: string,
  instanceCode: string,
): OnBaseMeetingRaw {

  const segment = instanceCode.toUpperCase();
  const idStr = String(m.id);

  const agendaViewUrl = m.isAgendaAvailable
    ? `${baseUrl}/OnBaseAgendaOnline${segment}/Meetings/ViewMeeting?id=${idStr}&doctype=1`
    : null;

  const agendaDownloadUrl = m.isAgendaAvailable && m.agendaUniqueName.length > 0
    ? `${baseUrl}/OnBaseAgendaOnline${segment}/Documents/DownloadFileBytes/${m.agendaUniqueName}?documentType=1&meetingId=${idStr}`
    : null;
  const agendaFilename = m.isAgendaAvailable && m.agendaUniqueName.length > 0
    ? `${m.agendaUniqueName}.pdf`
    : null;
  const minutesDownloadUrl = m.isMinutesAvailable && m.minutesUniqueName.length > 0
    ? `${baseUrl}/OnBaseAgendaOnline${segment}/Documents/DownloadFileBytes/${m.minutesUniqueName}?documentType=2&meetingId=${idStr}`
    : null;

  const tIndex = m.time.indexOf("T");
  if (tIndex === -1) {
    throw new Error(
      `OnBase search-page meeting id=${String(m.id)}: Time=${m.time} is missing the 'T' separator (server contract drift)`,
    );
  }
  const meetingDate = m.time.slice(0, tIndex);
  return Object.freeze({
    meetingId: m.id,
    agendaViewUrl,
    agendaDownloadUrl,
    agendaFilename,
    minutesDownloadUrl,
    meetingName: m.name,
    meetingDate,
    meetingTypeName: m.meetingTypeName,
  });
}
