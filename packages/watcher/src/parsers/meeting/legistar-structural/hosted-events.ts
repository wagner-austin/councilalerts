import { clockMinutes } from "../../agenda-pdf/start-time.js";
import {
  eventHasPublishedAgenda as legistarEventHasPublishedAgenda,
} from "../../../clients/legistar/published-agenda.js";
import type { LegistarEvent } from "../../../clients/legistar/types.js";

import type { HostedAgenda, HostedMeeting } from "../hosted-agenda.js";

export function hostedMeetingOf(event: LegistarEvent): HostedMeeting {
  return {
    date: event.eventDate.slice(0, 10),
    startMinutes: event.eventTime === null ? null : clockMinutes(event.eventTime),
    meetingType: null,
  };
}

export async function eventsWithAnAgenda(
  events: readonly LegistarEvent[],
  hostedAgenda: HostedAgenda | null,
): Promise<readonly LegistarEvent[]> {
  const read: LegistarEvent[] = [];
  for (const event of events) {
    if (legistarEventHasPublishedAgenda(event) || (hostedAgenda !== null && (await hostedAgenda(hostedMeetingOf(event))) !== null)) {
      read.push(event);
    }
  }
  return read;
}
