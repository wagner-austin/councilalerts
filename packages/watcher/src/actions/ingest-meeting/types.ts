import type {
  PlatformKeyOwner,
  ReconcileMeetingCascadeResult,
} from "@councilalerts/db";
import type { IngestionTier, ParsedMeeting } from "@councilalerts/civic-sources";
import type { PlatformKeyType } from "@councilalerts/shared";

export interface IngestMeetingInput {

  readonly tenantId: string;

  readonly meetings: readonly ParsedMeeting[];

  readonly ingestionTier: IngestionTier | null;

  readonly minutesDeferTo?: PlatformKeyType;

  readonly protectedNoticeUrlsByGroup?: ReadonlyMap<string, ReadonlySet<string>>;

  readonly listedNotices?: readonly ParsedMeeting[];

  readonly logSettledNotice?: (message: string) => void;
}

export interface IngestMeetingFailure {

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly date: string;

  readonly name: string;

  readonly contentDigest: string;

  readonly minutesUrl: string | null;

  readonly videoUrl: string | null;

  readonly minutesDigest: string;

  readonly error: string;

  readonly terminal: boolean;
}

export interface IngestMeetingResult {

  readonly attempted: number;

  readonly resolvedMeetingIds: ReadonlyMap<string, number>;

  readonly succeeded: number;

  readonly meetingsInserted: number;

  readonly meetingsExisting: number;

  readonly meetingsReconciled: number;

  readonly agendaItemsInserted: number;

  readonly attachmentsInserted: number;

  readonly reconcileAgendaItemsInserted: number;

  readonly reconcileAgendaItemsUpdated: number;

  readonly reconcileAgendaItemsDeleted: number;

  readonly reconcileAttachmentsInserted: number;

  readonly reconcileAttachmentsUpdated: number;

  readonly reconcileAttachmentsDeleted: number;

  readonly syntheticMinutesWritten: number;

  readonly meetingsAbsorbedProceduralNotice: number;

  readonly meetingsSkippedProceduralNotice: number;

  readonly meetingsNoUrlProceduralNotice: number;

  readonly meetingsRenamedInPlace: number;

  readonly failures: readonly IngestMeetingFailure[];
}

export interface PerMeetingIngested {

  readonly kind: "ingested";
  readonly isNew: boolean;

  readonly meetingId: number;
  readonly agendaItemsInserted: number;
  readonly attachmentsInserted: number;

  readonly reconcile: ReconcileMeetingCascadeResult | null;

  readonly syntheticMinutesWritten: boolean;
}

export interface PerMeetingProvenanceConflict {

  readonly kind: "provenance-conflict";

  readonly bodyId: number;

  readonly owners: readonly PlatformKeyOwner[];

  readonly message: string;
}
