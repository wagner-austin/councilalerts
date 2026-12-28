import {
  PlatformKeyType,
  findPlatformKey,
} from "@councilalerts/shared";
import type { ParsedMeeting } from "@councilalerts/civic-sources";

export enum ExtractPdfMeetingSource {
  Attachments = "attachments",
  Minutes = "minutes",
  Agenda = "agenda",
}

export function _baseMeetingMetadata(
  meeting: ParsedMeeting,
): Readonly<Record<string, string>> {
  const base: Record<string, string> = {
    jurisdiction: meeting.jurisdiction,
    bodySlug: meeting.bodySlug,
    meetingDate: meeting.date,

    meetingName: meeting.name,
  };
  const eventId = findPlatformKey(meeting.platformKeys, PlatformKeyType.GranicusEventId);
  if (eventId !== null) {
    base["eventId"] = eventId;
  }
  return Object.freeze(base);
}
