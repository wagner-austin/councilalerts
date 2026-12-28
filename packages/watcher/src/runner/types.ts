import type { ParsedMeeting, SourceObservation } from "@councilalerts/civic-sources";
import type { ParsedItem } from "../parsers/registry.js";
import type { UnresolvedMeeting } from "./unresolved.js";
import type {
  IngestMeetingActionResult,
  ItemFailure,
  ItemsActionFn,
  MeetingFailure,
} from "../actions/types/index.js";

export const _EMPTY_ITEMS: readonly ParsedItem[] = Object.freeze([]);
export const _EMPTY_MEETINGS: readonly ParsedMeeting[] = Object.freeze([]);
export const _EMPTY_DISPATCHED: readonly (
  | DispatchedItemsActionResult
  | DispatchedMeetingsActionResult
)[] = Object.freeze([]);
export const _EMPTY_KEYS: readonly string[] = Object.freeze([]);
export const _EMPTY_ITEM_FAILURES: readonly ItemFailure[] = Object.freeze([]);
export const _EMPTY_MEETING_FAILURES: readonly MeetingFailure[] = Object.freeze([]);
export const _EMPTY_UNRESOLVED_MEETINGS: readonly UnresolvedMeeting[] = Object.freeze([]);

export interface DryRunOptions {

  readonly dryRun: true;

  readonly redrive?: boolean;

  readonly redrivePlatformKeys?: readonly string[];
}

export interface DispatchRunOptions {

  readonly dryRun: false;

  readonly redrive?: boolean;

  readonly redrivePlatformKeys?: readonly string[];

  readonly runId: number;

  readonly priority: number;
}

export interface DispatchedItemsActionResult {
  readonly kind: "items";
  readonly result: Awaited<ReturnType<ItemsActionFn>>;
}

export interface DispatchedMeetingsActionResult {
  readonly kind: "meetings";
  readonly result: IngestMeetingActionResult;
}

export interface RunReport {

  readonly fetchKind: "items" | "meetings";

  readonly items: readonly ParsedItem[];

  readonly newItems: readonly ParsedItem[];

  readonly meetings: readonly ParsedMeeting[];

  readonly testMeetings: readonly ParsedMeeting[];

  readonly newMeetings: readonly ParsedMeeting[];

  readonly actionResults: readonly (
    | DispatchedItemsActionResult
    | DispatchedMeetingsActionResult
  )[];

  readonly markedSeenKeys: readonly string[];

  readonly deferredKeys: readonly string[];

  readonly pendingKeys: readonly string[];

  readonly itemsSucceeded: number;

  readonly itemsTerminallyFailed: number;

  readonly itemsSkipped: number;

  readonly itemsPending: number;

  readonly itemFailures: readonly ItemFailure[];

  readonly meetingFailures: readonly MeetingFailure[];

  readonly unresolvedMeetings: readonly UnresolvedMeeting[];

  readonly sourceObservation?: SourceObservation;
}
