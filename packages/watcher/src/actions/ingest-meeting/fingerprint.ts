import { PlatformKeyType, findPlatformKey, meetingParseRevision, sha256HexOfStrings } from "@councilalerts/shared";
import type { ParsedMeeting, ScheduledMeetingLinks } from "@councilalerts/civic-sources";
import type { MeetingFailure } from "../types/index.js";
import type { IngestMeetingFailure } from "./types.js";

export function meetingIdentityKey(meeting: ParsedMeeting): string {
  const eventId = findPlatformKey(meeting.platformKeys, PlatformKeyType.GranicusEventId);
  const discriminator =
    eventId === null ? `${meeting.date}|${meeting.name}` : eventId;
  return `${meeting.jurisdiction}|${meeting.bodySlug}|${discriminator}`;
}

export function fingerprintMeeting(
  eventId: string | null,
  jurisdiction: string,
  bodySlug: string,
  date: string,
  name: string,
  contentDigest: string,
  minutesUrl: string | null,
  videoUrl: string | null,
  minutesDigest: string,
  parseRevision: number,
  startTime: string | null,
  location: string | null,
  scheduled: boolean,
  scheduledLinks: ScheduledMeetingLinks | null,
): string {
  const minutesSuffix = minutesDigest === "" ? "" : `|m:${minutesDigest}`;
  const revisionSuffix = parseRevision === 0 ? "" : `|r:${String(parseRevision)}`;
  const startTimeSuffix = startTime === null ? "" : `|t:${startTime}`;
  const locationSuffix = location === null ? "" : `|l:${sha256HexOfStrings([location])}`;
  const scheduledSuffix = scheduled ? "|s:scheduled" : "";
  const scheduledLinksSuffix =
    scheduledLinks === null
      ? ""
      : `|sl:${sha256HexOfStrings([scheduledLinks.agendaUrl ?? "", scheduledLinks.videoUrl ?? ""])}`;
  const urlSuffix =
    `|${minutesUrl ?? ""}|${videoUrl ?? ""}` +
    `${minutesSuffix}${revisionSuffix}${startTimeSuffix}${locationSuffix}${scheduledSuffix}${scheduledLinksSuffix}`;
  if (eventId !== null) {
    return `${jurisdiction}|${bodySlug}|${eventId}|${contentDigest}${urlSuffix}`;
  }
  return `${jurisdiction}|${bodySlug}|${date}|${name}|${contentDigest}${urlSuffix}`;
}

export function fingerprintParsedMeeting(meeting: ParsedMeeting): string {
  return fingerprintMeeting(
    findPlatformKey(meeting.platformKeys, PlatformKeyType.GranicusEventId),
    meeting.jurisdiction,
    meeting.bodySlug,
    meeting.date,
    meeting.name,
    meeting.contentDigest,
    meeting.minutesUrl,
    meeting.videoUrl,
    minutesDigestOf(meeting),
    meetingParseRevision(meeting.platformKeys),
    meeting.startTime,
    meeting.location,
    meeting.scheduled,
    meeting.scheduledLinks,
  );
}

export function minutesDigestOf(meeting: ParsedMeeting): string {
  if (meeting.minutesText === null || meeting.minutesText === "") return "";
  return sha256HexOfStrings([meeting.minutesText]);
}

function failureFingerprint(
  meeting: Pick<
    ParsedMeeting,
    "jurisdiction" | "bodySlug" | "date" | "name" | "contentDigest" | "minutesUrl" | "videoUrl"
  >,
  minutesDigest: string,
): string {
  return fingerprintMeeting(
    null,
    meeting.jurisdiction,
    meeting.bodySlug,
    meeting.date,
    meeting.name,
    meeting.contentDigest,
    meeting.minutesUrl,
    meeting.videoUrl,
    minutesDigest,
    0,
    null,
    null,
    false,
    null,
  );
}

export function _toMeetingFailure(failure: IngestMeetingFailure): MeetingFailure {
  return Object.freeze({
    fingerprint: failureFingerprint(failure, failure.minutesDigest),
    jurisdiction: failure.jurisdiction,
    bodySlug: failure.bodySlug,
    date: failure.date,
    name: failure.name,
    error: failure.error,
    terminal: failure.terminal,
  });
}

export function _computeTerminallyFailedFingerprints(
  meetings: readonly ParsedMeeting[],
  failures: readonly MeetingFailure[],
): readonly string[] {
  const terminalSet = new Set<string>(
    failures.filter((f) => f.terminal).map((f) => f.fingerprint),
  );
  if (terminalSet.size === 0) return Object.freeze([]);
  const terminal: string[] = [];
  for (const meeting of meetings) {

    if (!terminalSet.has(failureFingerprint(meeting, minutesDigestOf(meeting)))) continue;
    terminal.push(fingerprintParsedMeeting(meeting));
  }
  return Object.freeze(terminal);
}

export function _computeSucceededFingerprints(
  meetings: readonly ParsedMeeting[],
  failures: readonly MeetingFailure[],
): readonly string[] {
  const failedSet = new Set<string>(failures.map((f) => f.fingerprint));
  const succeeded: string[] = [];
  for (const meeting of meetings) {

    const fpSuccess = fingerprintParsedMeeting(meeting);
    const fpFailure = failureFingerprint(meeting, minutesDigestOf(meeting));
    if (!failedSet.has(fpFailure) && !failedSet.has(fpSuccess)) {
      succeeded.push(fpSuccess);
    }
  }
  return Object.freeze(succeeded);
}
