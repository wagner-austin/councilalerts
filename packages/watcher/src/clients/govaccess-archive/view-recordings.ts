import type { MeetingListEntry } from "../granicus/meeting-list-walker.js";
import { MeetingType } from "@councilalerts/civic-sources";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import type { GovAccessArchiveMeeting } from "./year-table.js";

const CANCELLED = /\bcancel/i;

export interface GovAccessAmbiguousRecording {

  readonly date: string;

  readonly session: string;

  readonly recordings: readonly string[];
}

export interface GovAccessViewRecordings {

  readonly meetings: readonly GovAccessArchiveMeeting[];

  readonly ambiguous: readonly GovAccessAmbiguousRecording[];
}

export function govAccessMeetingCancelled(meeting: GovAccessArchiveMeeting): boolean {
  return meeting.keyItems !== null && CANCELLED.test(meeting.keyItems);
}

export function withViewRecordings(
  meetings: readonly GovAccessArchiveMeeting[],
  entries: readonly MeetingListEntry[],
  titlePattern: string | undefined,
  resolveType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): GovAccessViewRecordings {
  const admits = titlePattern === undefined ? null : new RegExp(titlePattern, "i");
  const ambiguous: GovAccessAmbiguousRecording[] = [];
  const read = meetings.map((meeting): GovAccessArchiveMeeting => {
    const session = meeting.session;
    if (meeting.recordingUrl !== null || session === null) return meeting;
    const type = resolveType({
      name: session,
      declared: null,
      cancelled: govAccessMeetingCancelled(meeting),
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: null,
      bodyName: null,
    });
    if (type === MeetingType.Cancelled) return meeting;
    const fits = entries.flatMap((entry) =>
      entry.videoUrl !== null &&
      entry.recordingMinutes !== 0 &&
      entry.date === meeting.date &&
      entry.meetingType === type &&
      (admits === null || admits.test(entry.name))
        ? [entry.videoUrl]
        : [],
    );
    const [only] = fits;
    if (only === undefined) return meeting;
    if (fits.length > 1) {
      ambiguous.push({ date: meeting.date, session, recordings: fits });
      return meeting;
    }
    return { ...meeting, recordingUrl: only };
  });
  return { meetings: read, ambiguous };
}
