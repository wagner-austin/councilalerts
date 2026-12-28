import { isTestMeeting } from "@councilalerts/civic-sources";
import type { ParsedMeeting } from "@councilalerts/civic-sources";

export interface TestMeetingPartition {

  readonly kept: readonly ParsedMeeting[];

  readonly testMeetings: readonly ParsedMeeting[];
}

export function partitionTestMeetings(
  meetings: readonly ParsedMeeting[],
): TestMeetingPartition {
  const kept: ParsedMeeting[] = [];
  const testMeetings: ParsedMeeting[] = [];
  for (const meeting of meetings) {
    (isTestMeeting(meeting.name) ? testMeetings : kept).push(meeting);
  }
  return Object.freeze({
    kept: Object.freeze(kept),
    testMeetings: Object.freeze(testMeetings),
  });
}

export function describeDroppedTestMeetings(
  watcherName: string,
  testMeetings: readonly ParsedMeeting[],
): string | null {
  if (testMeetings.length === 0) return null;
  const named = testMeetings.map((m) => `${m.date} ${JSON.stringify(m.name)}`);
  return (
    `Watcher ${watcherName}: ${String(testMeetings.length)} test meeting(s) ` +
    `dropped before dispatch: ${named.join("; ")}`
  );
}
