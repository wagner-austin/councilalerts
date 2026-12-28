import type {
  ItemFailure,
} from "./failures.js";

export interface ItemsPartitionFields {

  readonly succeededItemKeys: readonly string[];

  readonly terminallyFailedItemKeys: readonly string[];

  readonly pendingItemKeys: readonly string[];

  readonly failures: readonly ItemFailure[];
}

interface ItemsActionResult extends ItemsPartitionFields {

  readonly attempted: number;

  readonly succeeded: number;

  readonly jobIds: readonly string[];
}

export type NoItemsHandled = Omit<ItemsActionResult, "failures">;

export interface ExtractPdfActionResult extends ItemsActionResult {
  readonly type: "extract_pdf";

  readonly ineligibleItemKeys: readonly string[];
}

export interface TranscribeMeetingActionResult extends ItemsActionResult {
  readonly type: "transcribe_meeting";
}

export interface LinkMeetingDocumentsActionResult extends ItemsActionResult {
  readonly type: "link_meeting_documents";

  readonly linkedAttachmentCount: number;

  readonly linkedAttachmentIds: readonly number[];

  readonly linkedAgendaCount: number;

  readonly linkedAgendaIds: readonly number[];

  readonly linkedMinutesCount: number;

  readonly linkedMinutesIds: readonly number[];

  readonly linkedApprovedMinutesCount: number;

  readonly linkedApprovedMinutesIds: readonly number[];

  readonly linkedHeldMinutesCount: number;

  readonly linkedHeldMinutesIds: readonly number[];

  readonly linkedCategoryCount: number;

  readonly linkedCategoryDocumentIds: readonly string[];

  readonly linkedRoleCategoryCount: number;

  readonly linkedRoleCategoryDocumentIds: readonly string[];

  readonly unlinkedRoleCategoryCount: number;

  readonly unlinkedRoleCategoryDocumentIds: readonly string[];
}

export interface RedriveStrandedAttachmentsActionResult extends ItemsActionResult {
  readonly type: "redrive_stranded_attachments";

  readonly reopenedMeetingCount: number;

  readonly reopenedMeetingIds: readonly number[];

  readonly strandedAttachmentCount: number;

  readonly resubmittedAttachmentCount: number;
}

export interface RedriveFailedTranscriptionsActionResult extends ItemsActionResult {
  readonly type: "redrive_failed_transcriptions";

  readonly candidateMeetingIds: readonly number[];

  readonly resubmittedMeetingCount: number;
}
