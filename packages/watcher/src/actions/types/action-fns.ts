import type {
  ActionContext,
  ItemsActionInput,
  MeetingsActionInput,
} from "./context.js";
import type {
  ExtractPdfActionResult,
  ItemsPartitionFields,
  LinkMeetingDocumentsActionResult,
  RedriveFailedTranscriptionsActionResult,
  RedriveStrandedAttachmentsActionResult,
  TranscribeMeetingActionResult,
} from "./item-results.js";
import type {
  IngestMeetingActionResult,
} from "./meeting-results.js";

export interface ItemsActionFn {
  (
    input: ItemsActionInput,
    ctx: ActionContext,
  ): Promise<
    | ExtractPdfActionResult
    | LinkMeetingDocumentsActionResult
    | RedriveFailedTranscriptionsActionResult
    | RedriveStrandedAttachmentsActionResult
    | TranscribeMeetingActionResult
  >;
}

export const ITEMS_ACTION_RESULTS_DECLARE_PARTITION: Awaited<
  ReturnType<ItemsActionFn>
> extends ItemsPartitionFields
  ? true
  : never = true;

export interface MeetingsActionFn {
  (
    input: MeetingsActionInput,
    ctx: ActionContext,
  ): Promise<IngestMeetingActionResult>;
}

export interface RegisteredItemsAction {
  readonly kind: "items";
  readonly fn: ItemsActionFn;
}

export interface RegisteredBodyAction {
  readonly kind: "body";
  readonly fn: ItemsActionFn;
}

export interface RegisteredMeetingsAction {
  readonly kind: "meetings";
  readonly fn: MeetingsActionFn;
}
