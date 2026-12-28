import type { MeetingPlatform, PlatformKey, PlatformKeyType } from "@councilalerts/shared";
import type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
} from "../download-access.js";
import { MeetingType } from "../meeting/meeting-type.js";
import type { ParsedAgendaItem } from "./agenda-item.js";
import {
  assertScheduledMeetingLinks,
  type ScheduledMeetingLinks,
} from "./scheduled-links.js";

export interface ParsedMeeting {
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly platform: MeetingPlatform;
  readonly date: string;

  readonly startTime: string | null;

  readonly location: string | null;
  readonly meetingType: MeetingType;
  readonly name: string;
  readonly agendaUrl: string | null;
  readonly agendaExtractUrl: string | null;
  readonly minutesUrl: string | null;
  readonly videoUrl: string | null;
  readonly platformKeys: readonly PlatformKey[];
  readonly agendaItems: readonly ParsedAgendaItem[];
  readonly minutesText: string | null;

  readonly unplacedDocuments: readonly string[] | null;

  readonly unservedDocuments: readonly string[];

  readonly itemsDeferTo: PlatformKeyType | null;

  readonly distinctFrom: readonly PlatformKey[];
  readonly contentDigest: string;

  readonly documentAccess: DownloadAccessOpen | DownloadAccessHeaders;

  readonly videoPassword: string;

  readonly scheduled: boolean;

  readonly scheduledLinks: ScheduledMeetingLinks | null;
}

export interface EncodedPlatformKey {
  readonly key_type: PlatformKeyType;
  readonly key_value: string;
}

export function assertScheduledMeetingInvariants(
  meeting: Pick<
    ParsedMeeting,
    | "scheduled"
    | "scheduledLinks"
    | "date"
    | "meetingType"
    | "agendaUrl"
    | "agendaExtractUrl"
    | "minutesUrl"
    | "videoUrl"
    | "agendaItems"
    | "minutesText"
    | "platformKeys"
  >,
  field: string,
): void {
  assertScheduledMeetingLinks(meeting.scheduled, meeting.scheduledLinks, field);
  if (!meeting.scheduled) return;
  if (meeting.date === "") {
    throw new Error(`${field}: scheduled meeting must carry a non-empty ISO date`);
  }
  if (meeting.meetingType === MeetingType.Cancelled) {
    throw new Error(`${field}: scheduled meeting must not have meetingType 'cancelled'`);
  }
  if (meeting.platformKeys.length === 0) {
    throw new Error(`${field}: scheduled meeting must carry at least one platformKey`);
  }
  if (
    meeting.agendaUrl !== null ||
    meeting.agendaExtractUrl !== null ||
    meeting.minutesUrl !== null ||
    meeting.videoUrl !== null ||
    meeting.minutesText !== null ||
    meeting.agendaItems.length > 0
  ) {
    throw new Error(
      `${field}: scheduled meeting must carry no published URLs, minutes text, or agenda items`,
    );
  }
}
