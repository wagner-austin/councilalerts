import {
  finalizeParsedMeeting,
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
  type IngestionTier,
  type ParsedMeeting,
  type RegisteredBody,
  type ScheduledMeetingLinks,
} from "@councilalerts/civic-sources";
import type { ScheduledHorizon } from "../parsers/registry.js";

export class ScheduleTierActionForbiddenError extends Error {
  readonly code = "SCHEDULE_TIER_ACTION_FORBIDDEN";
  readonly watcherName: string;
  readonly actionType: string;

  constructor(watcherName: string, actionType: string) {
    super(
      `SCHEDULE_TIER_ACTION_FORBIDDEN: schedule-tier watcher "${watcherName}" ` +
        `cannot dispatch action "${actionType}" — only "ingest_meeting" is allowed`,
    );
    this.name = "ScheduleTierActionForbiddenError";
    this.watcherName = watcherName;
    this.actionType = actionType;
  }
}

export function ingestionTierForWatcher(
  registry: readonly RegisteredBody[],
  watcherName: string,
): IngestionTier | null {
  for (const body of registry) {
    for (const source of body.meetingSources ?? []) {
      if (source.watcherName === watcherName) {
        return body.ingestionTier;
      }
    }
  }
  return null;
}

function extractScheduledLinks(
  meeting: ParsedMeeting,
): ScheduledMeetingLinks | null {
  const agendaUrl = meeting.agendaUrl ?? meeting.scheduledLinks?.agendaUrl ?? null;
  const videoUrl = meeting.videoUrl ?? meeting.scheduledLinks?.videoUrl ?? null;
  if (agendaUrl === null && videoUrl === null) {
    return null;
  }
  return Object.freeze({ agendaUrl, videoUrl });
}

export function projectMeetingsForScheduleTier(
  meetings: readonly ParsedMeeting[],
  horizon: ScheduledHorizon,
): readonly ParsedMeeting[] {
  const kept: ParsedMeeting[] = [];
  for (const meeting of meetings) {
    if (
      meeting.date === "" ||
      meeting.date < horizon.today ||
      meeting.date > horizon.through ||
      meeting.meetingType === MeetingType.Cancelled
    ) {
      continue;
    }
    kept.push(
      finalizeParsedMeeting({
        jurisdiction: meeting.jurisdiction,
        bodySlug: meeting.bodySlug,
        platform: meeting.platform,
        date: meeting.date,
        startTime: meeting.startTime,
        location: meeting.location,
        meetingType: meeting.meetingType,
        name: meeting.name,
        agendaUrl: null,
        agendaExtractUrl: null,
        minutesUrl: null,
        videoUrl: null,
        platformKeys: meeting.platformKeys,
        agendaItems: Object.freeze([]),
        minutesText: null,
        unplacedDocuments: null,
        unservedDocuments: Object.freeze([]),
        itemsDeferTo: null,
        distinctFrom: Object.freeze([]),
        videoPassword: "",
        documentAccess: OPEN_DOWNLOAD_ACCESS,
        scheduled: true,
        scheduledLinks: extractScheduledLinks(meeting),
      }),
    );
  }
  return Object.freeze(kept);
}
