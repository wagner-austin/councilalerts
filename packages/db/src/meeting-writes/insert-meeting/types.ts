import type {
  MeetingType,
  ScheduledMeetingLinks,
} from "@councilalerts/civic-sources";
import type { PlatformKey, PlatformKeyType } from "@councilalerts/shared";
import type {
  MtgMeeting,
} from "../../types/mtg-meeting.js";

export interface InsertMtgMeetingParams {

  readonly tenantId: string;
  readonly bodyId: number;

  readonly date: string;

  readonly startTime: string | null;

  readonly location: string | null;

  readonly meetingType: MeetingType;
  readonly name: string;
  readonly agendaUrl: string | null;

  readonly agendaExtractUrl?: string | null;
  readonly minutesUrl: string | null;
  readonly videoUrl: string | null;

  readonly scheduled: boolean;

  readonly scheduledLinks: ScheduledMeetingLinks | null;

  readonly platformKeys: readonly PlatformKey[];

  readonly distinctFrom?: readonly PlatformKey[];

  readonly minutesDeferTo?: PlatformKeyType;

  readonly itemsDeferTo?: PlatformKeyType;
}

export interface MtgMeetingInsertResult {
  readonly meeting: MtgMeeting;
  readonly isNew: boolean;
}
