import type { IngestMeetingResult } from "../ingest-meeting/types.js";
import type {
  MeetingFailure,
} from "./failures.js";

export interface IngestMeetingActionResult extends Omit<IngestMeetingResult, "failures"> {
  readonly type: "ingest_meeting";

  readonly succeededFingerprints: readonly string[];

  readonly terminallyFailedFingerprints: readonly string[];

  readonly failures: readonly MeetingFailure[];
}
