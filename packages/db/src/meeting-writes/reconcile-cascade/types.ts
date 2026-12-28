import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import type { MeetingPlatform } from "@councilalerts/shared";

export interface ReconcileMeetingCascadeParams {

  readonly meetingId: number;

  readonly parsedItems: readonly ParsedAgendaItem[];

  readonly writtenBy: MeetingPlatform;

  readonly protectedNoticeUrls?: ReadonlySet<string>;
}

export interface ReconcileMeetingCascadeResult {
  readonly itemsInserted: number;
  readonly itemsUpdated: number;
  readonly itemsDeleted: number;
  readonly attachmentsInserted: number;
  readonly attachmentsUpdated: number;
  readonly attachmentsDeleted: number;
}

