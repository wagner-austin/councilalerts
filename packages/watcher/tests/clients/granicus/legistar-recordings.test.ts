import { MeetingType } from "@councilalerts/civic-sources";
import type { MeetingListEntry } from "../../../src/clients/granicus/meeting-list-walker.js";
import { SeededRandom } from "@councilalerts/shared";
import { describe, expect, it } from "vitest";

import { assignLegistarRecordings, type LegistarRecordingEvent } from "../../../src/clients/granicus/legistar-recordings.js";

function clip(tenant: string, clipId: string, date: string, minutes: number | null, postedOn: string | null = date): MeetingListEntry {
  return {
    date,
    startTime: null,
    meetingType: MeetingType.Regular,
    name: `City Council on ${date}`,
    agendaUrl: null,
    minutesUrl: null,
    videoUrl: `https://${tenant}.granicus.com/player/clip/${clipId}?view_id=2`,
    eventId: null,
    clipId,
    recordingMinutes: minutes,
    postedOn,
  };
}

function event(eventId: number, date: string, clipId: string | null, cancelled = false): LegistarRecordingEvent {
  return { eventId, date, clipId, cancelled };
}

function outcome(entries: readonly MeetingListEntry[], events: readonly LegistarRecordingEvent[]): {
  readonly meetings: readonly (readonly [string | null, number | null])[];
  readonly unfiled: readonly (string | null)[];
} {
  const assigned = assignLegistarRecordings(entries, events);
  return {
    meetings: assigned.meetings.map((m) => [m.entry.clipId, m.eventId] as const),
    unfiled: assigned.unfiled.map((unfiled) => unfiled.entry.clipId),
  };
}

function reasons(entries: readonly MeetingListEntry[], events: readonly LegistarRecordingEvent[]): readonly string[] {
  return assignLegistarRecordings(entries, events).unfiled.map((unfiled) => `${unfiled.entry.clipId ?? "none"}: ${unfiled.reason}`);
}

describe("assignLegistarRecordings, on the views as read", () => {
  it("files Fullerton's 2022-09-20 clip its event names and leaves the silent posting beside it unfiled", () => {
    expect(
      outcome([clip("fullerton", "1537", "2022-09-20", 0), clip("fullerton", "1538", "2022-09-20", 250)], [
        event(2004, "2022-09-20", "1538"),
      ]),
    ).toEqual({ meetings: [["1538", 2004]], unfiled: ["1537"] });
  });

  it("files San Clemente's 2026-04-21 recording its event names and leaves the six rehearsals unfiled", () => {
    const rehearsals = [5, 1, 2, 8, 4, 1].map((minutes, i) => clip("san-clemente", String(261 + i), "2026-04-21", minutes));
    expect(outcome([...rehearsals, clip("san-clemente", "267", "2026-04-21", 443)], [event(1081, "2026-04-21", "267")])).toEqual({
      meetings: [["267", 1081]],
      unfiled: ["261", "262", "263", "264", "265", "266"],
    });
  });

  it("files a clip by the event that names it even when another clip of its date was posted first", () => {

    expect(
      outcome([clip("huntingtonbeach", "1943", "2023-05-16", 180), clip("huntingtonbeach", "1944", "2023-05-16", 95)], [
        event(2936, "2023-05-16", "1943"),
      ]),
    ).toEqual({ meetings: [["1943", 2936]], unfiled: ["1944"] });
  });

  it("gives the one recorded clip left on a date the event naming no recording, and the closed session beside it its own event", () => {

    expect(
      outcome([clip("fullerton", "1729", "2023-09-05", 30), clip("fullerton", "1730", "2023-09-05", 200)], [
        event(2358, "2023-09-05", "1730"),
        event(2352, "2023-09-05", null),
      ]),
    ).toEqual({ meetings: [["1729", 2352], ["1730", 2358]], unfiled: [] });
  });

  it("keeps a clip on a day Legistar lists nothing as a meeting of its own", () => {

    expect(
      outcome([clip("fullerton", "1386", "2022-01-18", 338)], [event(1990, "2022-01-04", null), event(1743, "2021-12-21", "1379")]),
    ).toEqual({ meetings: [["1386", null]], unfiled: [] });
  });

  it("files no meeting for a clip no event names that is named a test, posted before its day, or lists neither agenda nor recording", () => {

    const named = (entry: MeetingListEntry, name: string): MeetingListEntry => ({ ...entry, name });
    expect(
      outcome(
        [
          named(clip("huntingtonbeach", "1881", "2022-10-10", 42), "City Council on 2022-10-10 6:00 PM - GRANICUS TEST"),
          named(clip("huntingtonbeach", "2231", "2026-05-14", 35), "City Council/Public Financing Authority on 2026-05-14 2:00 PM - STAFF TRAINING"),
          clip("san-clemente", "123", "2024-05-01", 43, "2024-04-08"),
          clip("huntingtonbeach", "1900", "2022-12-13", 0),
          clip("huntingtonbeach", "1903", "2022-12-13", 12),
        ],
        [event(1, "2020-01-07", "1")],
      ),
    ).toEqual({ meetings: [["1903", null]], unfiled: ["1881", "2231", "123", "1900"] });

    expect(outcome([named(clip("huntingtonbeach", "1133", "2015-07-13", 0), "CC Special Meeting - 7/13/2015")], [])).toEqual({
      meetings: [["1133", null]],
      unfiled: [],
    });

    const withAgenda: MeetingListEntry = {
      ...clip("huntingtonbeach", "1901", "2022-12-13", 0),
      name: "City Council on 2022-12-13",
      agendaUrl: "https://huntingtonbeach.granicus.com/AgendaViewer.php?view_id=13&clip_id=1901",
    };
    expect(outcome([withAgenda, clip("huntingtonbeach", "1903", "2022-12-13", 12)], [])).toEqual({
      meetings: [["1901", null], ["1903", null]],
      unfiled: [],
    });
    expect(
      outcome(
        [named(clip("fullerton", "40", "2024-02-01", 0), "City Council Meeting"), named(clip("fullerton", "41", "2024-02-06", 120), "City Council Meeting")],
        [],
      ),
    ).toEqual({ meetings: [["40", null], ["41", null]], unfiled: [] });

    expect(outcome([clip("westminster", "5", "2020-07-06", 90, "2020-07-07")], [])).toEqual({ meetings: [["5", null]], unfiled: [] });
    expect(
      outcome([named(clip("huntingtonbeach", "6", "2024-01-09", 90), "City Council on 2024-01-09 - TEST")], [event(9, "2024-01-09", "6")]),
    ).toEqual({ meetings: [["6", 9]], unfiled: [] });
  });

  it("files a clip as of the day it was posted when Legistar lists nothing on the day its name writes and an event then", () => {

    expect(
      outcome([clip("fullerton", "1375", "2021-12-15", 252, "2021-12-16")], [event(2145, "2021-12-16", null), event(1743, "2021-12-21", "1379")]),
    ).toEqual({ meetings: [["1375", 2145]], unfiled: [] });

    expect(
      outcome([clip("fullerton", "1375", "2021-12-15", 252, "2021-12-16")], [event(2145, "2021-12-16", null), event(7, "2021-12-15", null)]),
    ).toEqual({ meetings: [["1375", 7]], unfiled: [] });
  });

  it("leaves a rehearsal posted before its day out of the one recorded clip a media-less event takes", () => {

    expect(
      outcome([clip("san-clemente", "266", "2026-04-21", 1, "2026-04-17"), clip("san-clemente", "267", "2026-04-21", 443)], [
        event(1081, "2026-04-21", null),
      ]),
    ).toEqual({ meetings: [["267", 1081]], unfiled: ["266"] });
  });

  it("gives no clip to a media-less event when two recorded clips are left, or only a silent one, or the event was cancelled", () => {
    const two = [clip("fullerton", "1", "2024-01-09", 60), clip("fullerton", "2", "2024-01-09", 90)];
    expect(outcome(two, [event(9, "2024-01-09", null)])).toEqual({ meetings: [], unfiled: ["1", "2"] });
    expect(outcome([clip("fullerton", "1", "2024-01-09", 0)], [event(9, "2024-01-09", null)])).toEqual({
      meetings: [],
      unfiled: ["1"],
    });
    expect(outcome([clip("fullerton", "1", "2024-01-09", 60)], [event(9, "2024-01-09", null, true)])).toEqual({
      meetings: [],
      unfiled: ["1"],
    });

    expect(
      outcome([clip("fullerton", "1", "2024-01-09", 60)], [event(9, "2024-01-09", null), event(10, "2024-01-09", null)]),
    ).toEqual({ meetings: [], unfiled: ["1"] });
  });

  it("files a clip with no Duration cell as recorded, and one with no player as not", () => {
    expect(outcome([clip("fullerton", "1", "2024-01-09", null)], [event(9, "2024-01-09", null)])).toEqual({
      meetings: [["1", 9]],
      unfiled: [],
    });
    const noPlayer: MeetingListEntry = { ...clip("fullerton", "1", "2024-01-09", 60), videoUrl: null };
    expect(outcome([noPlayer], [event(9, "2024-01-09", null)])).toEqual({ meetings: [], unfiled: ["1"] });
  });

  it("names no event for a row with no clip id: an upcoming agenda stays unfiled, a live player left alone takes its date's media-less event", () => {

    const upcoming: MeetingListEntry = {
      ...clip("fullerton", "x", "2024-01-09", null),
      clipId: null,
      videoUrl: null,
      eventId: "77",
      agendaUrl: "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&event_id=77",
    };
    expect(outcome([upcoming], [event(9, "2024-01-09", "1")])).toEqual({ meetings: [], unfiled: [null] });
    expect(outcome([upcoming], [event(9, "2024-01-09", null)])).toEqual({ meetings: [], unfiled: [null] });
    expect(outcome([upcoming], [event(9, "2024-01-10", null)])).toEqual({ meetings: [[null, null]], unfiled: [] });
    const live: MeetingListEntry = {
      ...upcoming,
      videoUrl: "https://fullerton.granicus.com/MediaPlayer.php?view_id=2&event_id=77",
      recordingMinutes: 120,
    };
    expect(outcome([live], [event(9, "2024-01-09", null)])).toEqual({ meetings: [[null, 9]], unfiled: [] });
  });

  it("files neither way a clip two events name, nor gives it to an event naming none", () => {
    expect(
      outcome([clip("fullerton", "5", "2024-01-09", 60)], [
        event(9, "2024-01-09", "5"),
        event(10, "2024-01-09", "5"),
        event(11, "2024-01-09", null),
      ]),
    ).toEqual({ meetings: [], unfiled: ["5"] });

    expect(
      outcome([clip("fullerton", "5", "2024-01-09", 60)], [event(9, "2024-01-02", "5"), event(10, "2024-01-16", "5")]),
    ).toEqual({ meetings: [], unfiled: ["5"] });
  });

  it("names the rule that unfiled each row: no event records it, several name it, a test, posted early, an empty start", () => {

    const named = (entry: MeetingListEntry, name: string): MeetingListEntry => ({ ...entry, name });
    expect(
      reasons(
        [
          { ...clip("fullerton", "1537", "2022-09-20", 0), agendaUrl: "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1537" },
          clip("fullerton", "1538", "2022-09-20", 250),
          clip("fullerton", "5", "2024-01-09", 60),
          named(clip("huntingtonbeach", "2231", "2026-05-14", 35), "City Council/Public Financing Authority on 2026-05-14 2:00 PM - STAFF TRAINING"),
          named(clip("huntingtonbeach", "8", "2022-09-20", 35), "City Council on 2022-09-20 - TEST MEETING"),
          clip("san-clemente", "123", "2024-05-01", 43, "2024-04-08"),
          clip("huntingtonbeach", "1900", "2022-12-13", 0),
          clip("huntingtonbeach", "1903", "2022-12-13", 12),
        ],
        [event(2004, "2022-09-20", "1538"), event(9, "2024-01-09", "5"), event(10, "2024-01-09", "5")],
      ),
    ).toEqual([
      "1537: no_event_records_it",
      "5: several_events_name_it",
      "2231: test_meeting",
      "8: test_meeting",
      "123: posted_before_its_day",
      "1900: empty_start",
    ]);
  });

  it("files a clip its event names even when the view dates it on another day", () => {
    expect(outcome([clip("fullerton", "7", "2024-01-10", 60)], [event(9, "2024-01-09", "7")])).toEqual({
      meetings: [["7", 9]],
      unfiled: [],
    });
  });
});

describe("assignLegistarRecordings, over seeded views", () => {
  it("files every row once, gives no event two clips, honours every naming and unfiles only rows of event days or rows no meeting", () => {
    const random = new SeededRandom(48_045_611);
    const next = (bound: number): number => random.int(0, bound - 1);
    for (let run = 0; run < 300; run += 1) {
      const dates = ["2024-01-02", "2024-01-09", "2024-01-16", "2024-01-23"];
      const entries = Array.from({ length: 1 + next(8) }, (_, i) => {
        const date = dates[next(dates.length)] ?? "";

        const postedOn = [date, dates[next(dates.length)] ?? "", null][next(3)] ?? null;
        const row = clip("fullerton", String(100 + i), date, [0, null, 5, 120][next(4)] ?? 0, postedOn);
        return next(6) === 0 ? { ...row, name: `${row.name} - TEST MEETING` } : row;
      });
      const events = Array.from({ length: next(5) }, (_, i) =>
        event(i + 1, dates[next(dates.length)] ?? "", next(2) === 0 ? null : String(100 + next(10)), next(5) === 0),
      );
      const assigned = assignLegistarRecordings(entries, events);
      const filed = [...assigned.meetings.map((m) => m.entry), ...assigned.unfiled.map((u) => u.entry)];
      expect(filed).toHaveLength(entries.length);
      expect(new Set(filed)).toEqual(new Set(entries));
      const eventIds = assigned.meetings.flatMap((m) => (m.eventId === null ? [] : [m.eventId]));
      expect(new Set(eventIds).size).toBe(eventIds.length);
      const eventDates = new Set(events.map((e) => e.date));

      const lists = (e: MeetingListEntry): boolean => e.recordingMinutes !== 0;
      const meetingLike = (e: MeetingListEntry): boolean =>
        !e.name.includes("TEST") &&
        !(e.postedOn !== null && e.postedOn < e.date) &&
        (lists(e) || !entries.some((o) => o.date === e.date && o.name === e.name && lists(o)));
      const dayOf = (e: MeetingListEntry): string =>
        !eventDates.has(e.date) && e.postedOn !== null && eventDates.has(e.postedOn) ? e.postedOn : e.date;
      for (const entry of entries) {
        const naming = events.filter((e) => e.clipId === entry.clipId);
        const meeting = assigned.meetings.find((m) => m.entry === entry);
        if (naming.length === 1) expect(meeting?.eventId).toBe(naming[0]?.eventId);
        if (naming.length > 1) expect(meeting).toBeUndefined();
        if (naming.length === 0 && !meetingLike(entry)) expect(meeting).toBeUndefined();
        if (naming.length === 0 && meetingLike(entry) && !eventDates.has(dayOf(entry))) expect(meeting?.eventId).toBeNull();
      }

      const reasonWorked = (e: MeetingListEntry): string => {
        if (events.filter((ev) => ev.clipId === e.clipId).length > 1) return "several_events_name_it";
        if (e.name.includes("TEST")) return "test_meeting";
        if (e.postedOn !== null && e.postedOn < e.date) return "posted_before_its_day";
        if (!lists(e) && entries.some((o) => o.date === e.date && o.name === e.name && lists(o))) return "empty_start";
        return "no_event_records_it";
      };
      for (const { entry: unfiled, reason } of assigned.unfiled) {
        const naming = events.filter((e) => e.clipId === unfiled.clipId).length;
        expect(naming > 1 || (naming === 0 && (!meetingLike(unfiled) || eventDates.has(dayOf(unfiled))))).toBe(true);
        expect(reason).toBe(reasonWorked(unfiled));
      }

      for (const meeting of assigned.meetings) {
        if (meeting.eventId === null || events.some((e) => e.clipId === meeting.entry.clipId)) continue;
        expect(meetingLike(meeting.entry)).toBe(true);
        const waiting = events.filter((e) => e.date === dayOf(meeting.entry) && e.clipId === null && !e.cancelled);
        expect(waiting.map((e) => e.eventId)).toEqual([meeting.eventId]);
        expect(meeting.entry.recordingMinutes).not.toBe(0);
      }

      const taken = new Set(eventIds);
      expect(assigned.unrecorded.map((e) => e.eventId)).toEqual(
        events.filter((e) => e.clipId === null && !e.cancelled && !taken.has(e.eventId)).map((e) => e.eventId),
      );
    }
  });
});

describe("assignLegistarRecordings' unrecorded events", () => {
  it("names the event of a day whose two recorded clips neither fits, and not one that sat no meeting, named its clip or took the one left", () => {
    const two = [clip("fullerton", "1", "2024-01-09", 60), clip("fullerton", "2", "2024-01-09", 90)];
    expect(assignLegistarRecordings(two, [event(9, "2024-01-09", null)]).unrecorded).toEqual([
      event(9, "2024-01-09", null),
    ]);
    expect(assignLegistarRecordings(two, [event(9, "2024-01-09", null, true)]).unrecorded).toEqual([]);
    expect(assignLegistarRecordings(two, [event(9, "2024-01-09", "2")]).unrecorded).toEqual([]);
    expect(assignLegistarRecordings([clip("fullerton", "1", "2024-01-09", 60)], [event(9, "2024-01-09", null)]).unrecorded).toEqual([]);

    expect(assignLegistarRecordings([], [event(9, "2024-01-09", null)]).unrecorded).toEqual([event(9, "2024-01-09", null)]);
  });
});
