import { createRealLegistarClient } from "../../../clients/legistar/client.js";
import { landsOnLegistarTraining, UnfiledReason } from "@councilalerts/civic-sources";
import { isTestMeeting } from "@councilalerts/civic-sources";
import type { GranicusLegistarRecordings, UnfiledListing } from "@councilalerts/civic-sources";
import type { MeetingListEntry } from "../../../clients/granicus/meeting-list-walker.js";
import { PlatformKeyType } from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";

import {
  assignLegistarRecordings,
  type LegistarRecordingEvent,
  type UnfiledClip,
} from "../../../clients/granicus/legistar-recordings.js";
import type { ParserContext } from "../../registry.js";
import { detectCancelled } from "../legistar-structural/event-kinds.js";
import { LEGISTAR_USER_AGENT } from "../legistar-structural/orchestrator.js";
import type { AgendaLandingReader } from "./relisted-clips.js";

export interface FiledClips {

  readonly entries: readonly MeetingListEntry[];

  readonly legistarEventOf: ReadonlyMap<MeetingListEntry, number>;

  readonly unfiled: readonly UnfiledListing[];
}

function unfiledListing(unfiled: UnfiledClip, unrecorded: readonly LegistarRecordingEvent[]): UnfiledListing {
  const { entry, reason } = unfiled;
  return Object.freeze({
    date: entry.date,
    name: entry.name,
    recording: entry.videoUrl,
    keys: granicusPlatformKeys(entry.eventId, entry.clipId, null),
    unrecordedMeetings: Object.freeze(
      unrecorded
        .filter((event) => event.date === entry.date)
        .map((event) => Object.freeze({ keyType: PlatformKeyType.LegistarEventId, keyValue: String(event.eventId) })),
    ),
    reason,
  });
}

export async function readLegistarRecordingEvents(
  recordings: GranicusLegistarRecordings | null,
  ctx: ParserContext,
): Promise<readonly LegistarRecordingEvent[] | null> {
  if (recordings === null) return null;
  const client = createRealLegistarClient(recordings.legistarClient, LEGISTAR_USER_AGENT, ctx.httpClient);
  return (await client.getEvents(recordings.legistarBodyIds))
    .filter((event) => !isTestMeeting(event.comment ?? ""))
    .map((event) => ({
      eventId: event.eventId,
      date: event.eventDate.slice(0, 10),
      clipId: event.media,
      cancelled: detectCancelled(event),
    }));
}

export function namedByAnEvent(entry: MeetingListEntry, events: readonly LegistarRecordingEvent[] | null): boolean {
  return entry.clipId !== null && events !== null && events.some((event) => event.clipId === entry.clipId);
}

export async function fileClipsByLegistarEvents(
  entries: readonly MeetingListEntry[],
  events: readonly LegistarRecordingEvent[] | null,
  landingOf: AgendaLandingReader,
): Promise<FiledClips> {
  if (events === null) return { entries, legistarEventOf: new Map(), unfiled: [] };
  const assigned = assignLegistarRecordings(entries, events);
  const training = await trainingSessions(assigned.meetings, events, landingOf);
  const meetings = assigned.meetings.filter((meeting) => !training.has(meeting.entry));
  const legistarEventOf = new Map<MeetingListEntry, number>();
  for (const meeting of meetings) {
    if (meeting.eventId !== null) legistarEventOf.set(meeting.entry, meeting.eventId);
  }
  const reasonOf = new Map<MeetingListEntry, UnfiledReason>(assigned.unfiled.map((clip) => [clip.entry, clip.reason]));
  for (const entry of training) reasonOf.set(entry, UnfiledReason.LegistarTraining);
  return {
    entries: meetings.map((meeting) => meeting.entry),
    legistarEventOf,
    unfiled: Object.freeze(
      entries.flatMap((entry) => {
        const reason = reasonOf.get(entry);
        return reason === undefined ? [] : [unfiledListing({ entry, reason }, assigned.unrecorded)];
      }),
    ),
  };
}

async function trainingSessions(
  meetings: readonly { readonly entry: MeetingListEntry; readonly eventId: number | null }[],
  events: readonly LegistarRecordingEvent[],
  landingOf: AgendaLandingReader,
): Promise<ReadonlySet<MeetingListEntry>> {
  const [firstDay] = events.map((event) => event.date).sort();
  const training = new Set<MeetingListEntry>();
  if (firstDay === undefined) return training;
  for (const { entry, eventId } of meetings) {
    if (eventId !== null || entry.agendaUrl === null || entry.date < firstDay) continue;
    if (landsOnLegistarTraining(await landingOf(entry.agendaUrl))) training.add(entry);
  }
  return training;
}

export function granicusPlatformKeys(
  eventId: string | null,
  clipId: string | null,
  legistarEventId: number | null,
): readonly PlatformKey[] {
  const keys: PlatformKey[] = [];
  if (eventId !== null) keys.push(Object.freeze({ keyType: PlatformKeyType.GranicusEventId, keyValue: eventId }));
  if (clipId !== null) keys.push(Object.freeze({ keyType: PlatformKeyType.GranicusClipId, keyValue: clipId }));
  if (legistarEventId !== null) {
    keys.push(Object.freeze({ keyType: PlatformKeyType.LegistarEventId, keyValue: String(legistarEventId) }));
  }
  return Object.freeze(keys);
}
