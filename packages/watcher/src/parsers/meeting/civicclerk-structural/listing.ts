import { MeetingType } from "@councilalerts/civic-sources";
import type { CivicClerkClient } from "../../../clients/civicclerk/client.js";
import type { CivicClerkEvent } from "../../../clients/civicclerk/decode.js";
import { htmlToVisibleText, requireMatchGroup } from "@councilalerts/shared";
import { PLATFORM_POLICY } from "../meeting-draft.js";
import type { PlatformPolicy } from "../platform-adapter.js";

export const AGENDA_FILE_TYPE = "Agenda";

export const MINUTES_FILE_TYPE = "Minutes";

export const PACKET_FILE_TYPE = "Agenda Packet";

const START_CLOCK = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):([0-5]\d)/;

const MINUTES_PER_HOUR = 60;

export function eventDate(event: CivicClerkEvent): string {
  return event.startDateTime.slice(0, 10);
}

function parseEventStartClock(event: CivicClerkEvent): readonly [string, string] {
  const match = START_CLOCK.exec(event.startDateTime);
  if (match === null) {
    throw new Error(
      `CIVICCLERK_START_MALFORMED: event ${String(event.id)} startDateTime "${event.startDateTime}" writes no THH:MM after its date`,
    );
  }
  return [requireMatchGroup(match, 1), requireMatchGroup(match, 2)];
}

export function eventStartTime(event: CivicClerkEvent): string {
  const [hour, minute] = parseEventStartClock(event);
  return `${hour}:${minute}`;
}

export function eventStartMinutes(event: CivicClerkEvent): number {
  const [hour, minute] = parseEventStartClock(event);
  return Number(hour) * MINUTES_PER_HOUR + Number(minute);
}

export function eventName(event: CivicClerkEvent): string {
  return htmlToVisibleText(event.eventName);
}

export function publishedFileUrl(
  event: CivicClerkEvent,
  fileType: string,
  client: CivicClerkClient,
): string | null {
  const file = event.publishedFiles.find((f) => f.type === fileType);
  return file === undefined ? null : client.meetingFileUrl(file.fileId);
}

export function listsMinutes(event: CivicClerkEvent): boolean {
  return event.publishedFiles.some((f) => f.type === MINUTES_FILE_TYPE);
}

export function isBareListingEvent(
  event: CivicClerkEvent,
  resolveType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): boolean {
  return (
    event.publishedFiles.length === 0 &&
    event.externalMediaUrl === null &&
    !event.hostsRecording &&
    resolveType({
      name: eventName(event),
      declared: null,
      cancelled: false,
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: null,
      bodyName: null,
    }) !== MeetingType.Cancelled
  );
}

export function relistsPublishedMeeting(
  event: CivicClerkEvent,
  events: readonly CivicClerkEvent[],
  resolveType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): boolean {
  if (event.externalMediaUrl !== null || event.hostsRecording) {
    return false;
  }
  if (event.publishedFiles.length === 0) {
    return events.some(
      (other) => other.id !== event.id && other.startDateTime === event.startDateTime && other.publishedFiles.length > 0,
    );
  }
  if (
    event.location !== null ||
    listsMinutes(event) ||
    event.publishedFiles.some((f) => f.type === PACKET_FILE_TYPE)
  ) {
    return false;
  }
  const eventType = resolveType({
    name: eventName(event),
    declared: null,
    cancelled: false,
    printedNotice: null,
    comment: null,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: null,
  });
  return events.some(
    (other) =>
      other.id !== event.id &&
      other.startDateTime === event.startDateTime &&
      other.location !== null &&
      other.publishedFiles.some((f) => f.type === PACKET_FILE_TYPE) &&
      resolveType({
        name: eventName(other),
        declared: null,
        cancelled: false,
        printedNotice: null,
        comment: null,
        fileSuffix: null,
        bodyLabel: null,
        bodyName: null,
      }) === eventType,
  );
}

export function minutesRecordedFor(
  event: CivicClerkEvent,
  printedDate: string | null,
  events: readonly CivicClerkEvent[],
): CivicClerkEvent | null {
  if (printedDate === null || printedDate === eventDate(event)) {
    return null;
  }
  const recorded = events.find((other) => other.id !== event.id && eventDate(other) === printedDate && listsMinutes(other));
  return recorded === undefined ? null : recorded;
}
