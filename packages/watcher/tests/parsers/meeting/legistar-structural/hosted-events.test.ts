import { describe, expect, it } from "vitest";

import { eventsWithAnAgenda, hostedMeetingOf } from "../../../../src/parsers/meeting/legistar-structural/hosted-events.js";
import { event } from "./_harness.js";

describe("hostedMeetingOf", () => {
  it("gives the event's date, its start in minutes past midnight, and no type", () => {
    const cases: readonly (readonly [string | null, string, number | null])[] = [
      ["5:00 PM", "2023-02-28", 1020],
      ["12:30 PM", "2024-06-18", 750],
      ["12:15 AM", "2020-01-07", 15],
      ["", "2023-09-05", null],
      [null, "2023-09-05", null],
    ];
    expect(cases.map(([eventTime, date]) => hostedMeetingOf(event(1, date, { eventTime })))).toEqual(
      cases.map(([, date, startMinutes]) => ({ date, startMinutes, meetingType: null })),
    );
  });
});

describe("eventsWithAnAgenda with no declared host", () => {
  it("reads every event Legistar publishes an agenda for by any one signal, in the listing's order, and no other", async () => {
    const unpublished = { agendaFile: null, agendaLastPublishedUtc: null, agendaStatusName: "Closed" };
    const listed = [
      event(10, "2024-01-09", { ...unpublished, agendaStatusName: "Final" }),
      event(11, "2024-01-23", unpublished),
      event(12, "2024-02-06", { ...unpublished, agendaFile: "https://x.legistar1.com/x/12_Agenda.pdf" }),
      event(13, "2024-02-20", { ...unpublished, agendaStatusName: "Final-revised" }),
      event(14, "2024-03-05", { ...unpublished, agendaStatusName: null }),
      event(15, "2024-03-19", { ...unpublished, agendaLastPublishedUtc: "2024-03-15T21:00:00" }),
      event(16, "2024-04-02", { ...unpublished, agendaStatusName: "Draft" }),
    ];
    expect((await eventsWithAnAgenda(listed, null)).map((e) => e.eventId)).toEqual([10, 12, 13, 15]);
  });
});
