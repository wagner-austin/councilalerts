import { isTestMeeting } from "@councilalerts/civic-sources";
import { UnfiledReason } from "@councilalerts/civic-sources";
import type { MeetingListEntry } from "./meeting-list-walker.js";

export interface LegistarRecordingEvent {

  readonly eventId: number;

  readonly date: string;

  readonly clipId: string | null;

  readonly cancelled: boolean;
}

export interface AssignedClip {

  readonly entry: MeetingListEntry;

  readonly eventId: number | null;
}

export interface UnfiledClip {

  readonly entry: MeetingListEntry;

  readonly reason: UnfiledReason;
}

export interface LegistarRecordingAssignment {

  readonly meetings: readonly AssignedClip[];

  readonly unfiled: readonly UnfiledClip[];

  readonly unrecorded: readonly LegistarRecordingEvent[];
}

function recorded(entry: MeetingListEntry): boolean {
  return entry.videoUrl !== null && entry.recordingMinutes !== 0;
}

function listsAnything(entry: MeetingListEntry): boolean {
  return entry.agendaUrl !== null || recorded(entry);
}

function notMeetingReason(entry: MeetingListEntry, entries: readonly MeetingListEntry[]): UnfiledReason | null {
  if (isTestMeeting(entry.name)) return UnfiledReason.TestMeeting;
  if (entry.postedOn !== null && entry.postedOn < entry.date) return UnfiledReason.PostedBeforeItsDay;
  const emptyStart =
    !listsAnything(entry) &&
    entries.some((other) => other.date === entry.date && other.name === entry.name && listsAnything(other));
  return emptyStart ? UnfiledReason.EmptyStart : null;
}

function onlyOf<T>(items: readonly T[]): T | null {
  const [first] = items;
  return first !== undefined && items.length === 1 ? first : null;
}

export function assignLegistarRecordings(
  entries: readonly MeetingListEntry[],
  events: readonly LegistarRecordingEvent[],
): LegistarRecordingAssignment {
  const namedBy = new Map<string, LegistarRecordingEvent[]>();
  for (const event of events) {
    if (event.clipId !== null) namedBy.set(event.clipId, [...(namedBy.get(event.clipId) ?? []), event]);
  }

  const namingOf = (entry: MeetingListEntry): readonly LegistarRecordingEvent[] =>
    entry.clipId === null ? [] : (namedBy.get(entry.clipId) ?? []);
  const eventDates = new Set(events.map((event) => event.date));

  const dayOf = (entry: MeetingListEntry): string =>
    !eventDates.has(entry.date) && entry.postedOn !== null && eventDates.has(entry.postedOn) ? entry.postedOn : entry.date;
  const notMeeting = new Map(entries.map((entry) => [entry, notMeetingReason(entry, entries)]));
  const meetingLike = (entry: MeetingListEntry): boolean => notMeeting.get(entry) === null;
  const byEntry = new Map<MeetingListEntry, number | null>();
  for (const entry of entries) {
    const naming = namingOf(entry);
    const only = onlyOf(naming);
    if (only !== null) byEntry.set(entry, only.eventId);
    else if (naming.length === 0 && meetingLike(entry) && !eventDates.has(dayOf(entry))) byEntry.set(entry, null);
  }
  for (const date of new Set(entries.map(dayOf))) {
    const waiting = onlyOf(events.filter((event) => event.date === date && event.clipId === null && !event.cancelled));
    const left = onlyOf(
      entries.filter((entry) => dayOf(entry) === date && !byEntry.has(entry) && recorded(entry) && meetingLike(entry)),
    );
    if (waiting !== null && left !== null && namingOf(left).length === 0) {
      byEntry.set(left, waiting.eventId);
    }
  }
  const taken = new Set(byEntry.values());

  const reasonOf = (entry: MeetingListEntry): UnfiledReason =>
    namingOf(entry).length === 0
      ? (notMeeting.get(entry) ?? UnfiledReason.NoEventRecordsIt)
      : UnfiledReason.SeveralEventsNameIt;
  return {
    meetings: entries.flatMap((entry) => {
      const eventId = byEntry.get(entry);
      return eventId === undefined ? [] : [{ entry, eventId }];
    }),
    unfiled: entries.filter((entry) => !byEntry.has(entry)).map((entry) => ({ entry, reason: reasonOf(entry) })),
    unrecorded: events.filter((event) => event.clipId === null && !event.cancelled && !taken.has(event.eventId)),
  };
}
