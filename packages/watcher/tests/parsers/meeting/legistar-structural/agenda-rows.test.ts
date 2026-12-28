import { describe, expect, it } from "vitest";

import {
  agendaRows,
  closingIndex,
  HeadingRank,
  openingIndex,
  readRow,
  RowKind,
} from "../../../../src/parsers/meeting/legistar-structural/agenda-rows.js";

import { eventItem } from "./_harness.js";

describe("readRow", () => {
  it("reads a numbered row as an entry, trimmed of its revision star", () => {
    const read = readRow(eventItem(1, { agendaNumber: " *17.", title: "Approve  the\nWarrant Register" }));
    expect([read.kind, read.label, read.text]).toEqual([RowKind.Entry, "17.", "Approve the Warrant Register"]);
  });

  it("reads an unnumbered row with a matter as an unlabelled entry", () => {
    const read = readRow(eventItem(1, { agendaNumber: null, title: "Written Communications", matterId: 4 }));
    expect([read.kind, read.label]).toEqual([RowKind.Entry, null]);
  });

  it("reads a label typed into an upper-case title as the entry's label", () => {
    const read = readRow(eventItem(1, { agendaNumber: null, title: "1. CONFERENCE WITH LEGAL COUNSEL - EXISTING LITIGATION" }));
    expect([read.kind, read.label, read.heading]).toEqual([
      RowKind.Entry,
      "1.",
      "1. CONFERENCE WITH LEGAL COUNSEL - EXISTING LITIGATION",
    ]);
  });

  it("reads an upper-case row as a major heading", () => {
    const read = readRow(eventItem(1, { agendaNumber: null, title: "CONSENT CALENDAR" }));
    expect([read.kind, read.rank, read.heading, read.rest]).toEqual([RowKind.Heading, HeadingRank.Major, "CONSENT CALENDAR", null]);
  });

  it("splits the upper-case words a row opens with from the text after them", () => {
    const read = readRow(eventItem(1, { agendaNumber: null, title: "PUBLIC COMMENTS - Comments on items not on the agenda" }));
    expect([read.kind, read.heading, read.rest]).toEqual([RowKind.Heading, "PUBLIC COMMENTS", "Comments on items not on the agenda"]);
  });

  it("reads a short title-case row as a minor heading and a sentence as text", () => {
    const minor = readRow(eventItem(1, { agendaNumber: null, title: "City Clerk" }));
    const text = readRow(eventItem(2, { agendaNumber: null, title: "the meeting is held in person and by video." }));
    expect([minor.kind, minor.rank, text.kind]).toEqual([RowKind.Heading, HeadingRank.Minor, RowKind.Text]);
  });
});

describe("agendaRows", () => {
  it("drops the rows the agenda does not print and orders the rest by agenda sequence", () => {
    const rows = agendaRows([
      eventItem(5, { agendaSequence: 4, agendaNumber: "2.", title: "Second", matterId: 2 }),
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: null }),
      eventItem(2, { agendaSequence: 2, agendaNumber: null, title: "PAGE BREAK" }),
      eventItem(3, { agendaSequence: 3, agendaNumber: "1.", title: "First", matterId: 1 }),
      eventItem(4, { agendaSequence: 5, agendaNumber: null, title: "END OF CONSENT CALENDAR * * *" }),
      eventItem(6, { agendaSequence: 6, agendaNumber: null, title: "* * *" }),
      eventItem(7, { agendaSequence: null, agendaNumber: "2.", title: "Second", matterId: 2 }),
    ]);
    expect(rows.map((row) => [row.index, row.row.eventItemId])).toEqual([
      [0, 3],
      [1, 5],
    ]);
  });
});

describe("openingIndex and closingIndex", () => {
  it("opens on the call to order and closes on the last adjournment without a matter", () => {
    const rows = agendaRows([
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: "the council will adjourn to closed session." }),
      eventItem(2, { agendaSequence: 2, agendaNumber: null, title: "ROLL CALL" }),
      eventItem(3, { agendaSequence: 3, agendaNumber: null, title: "CALL TO ORDER" }),
      eventItem(4, { agendaSequence: 4, agendaNumber: null, title: "ADJOURNMENT" }),
      eventItem(5, { agendaSequence: 5, agendaNumber: "9.", title: "Adjourn in memory of a resident", matterId: 9 }),
      eventItem(6, { agendaSequence: 6, agendaNumber: null, title: "Posted on the City Hall bulletin board." }),
    ]);
    const opening = openingIndex(rows);
    expect([opening, closingIndex(rows, opening)]).toEqual([2, 3]);
  });

  it("opens on the roll call without a call to order", () => {
    const rows = agendaRows([
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: "City Council Agenda" }),
      eventItem(2, { agendaSequence: 2, agendaNumber: "I.", title: "ROLL CALL - 4:00 p.m." }),
    ]);
    expect(openingIndex(rows)).toBe(1);
  });

  it("opens on the first row and closes on the last when neither is printed", () => {
    const rows = agendaRows([
      eventItem(1, { agendaSequence: 1, agendaNumber: "1.", title: "Budget Study", matterId: 1 }),
      eventItem(2, { agendaSequence: 2, agendaNumber: "2.", title: "Water Study", matterId: 2 }),
    ]);
    const opening = openingIndex(rows);
    expect([opening, closingIndex(rows, opening)]).toEqual([0, 1]);
  });
});
