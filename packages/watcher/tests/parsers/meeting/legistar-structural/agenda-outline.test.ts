import { describe, expect, it } from "vitest";

import { readLegistarAgenda } from "../../../../src/parsers/meeting/legistar-structural/agenda-outline.js";

import { eventItem } from "./_harness.js";

describe("readLegistarAgenda", () => {
  it("keeps an untitled numbered row in its place as '(no title)'", () => {
    const read = readLegistarAgenda([
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: "CALL TO ORDER" }),
      eventItem(2, { agendaSequence: 2, agendaNumber: "1.", title: null, matterId: 10 }),
      eventItem(3, { agendaSequence: 3, agendaNumber: null, title: "ADJOURNMENT" }),
    ]);
    expect(read.map((entry) => entry.title)).toEqual(["CALL TO ORDER", "(no title)", "ADJOURNMENT"]);
  });

  it("follows the agenda with the minutes-only rows whose matters it does not carry, in id order", () => {
    const read = readLegistarAgenda([
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: "CALL TO ORDER" }),
      eventItem(2, { agendaSequence: 2, agendaNumber: "1.", title: "Approval of Minutes", matterId: 5 }),
      eventItem(30, { agendaSequence: null, agendaNumber: null, title: "Second Written Comments", matterId: 7 }),
      eventItem(20, { agendaSequence: null, agendaNumber: null, title: "Written Comments", matterId: 6 }),
      eventItem(25, { agendaSequence: null, agendaNumber: "1.", title: "Approval of Minutes", matterId: 5 }),
      eventItem(26, { agendaSequence: null, agendaNumber: null, title: "The City Council convened at 6:00 p.m.", matterId: null }),
    ]);
    expect(read.map((entry) => entry.row.eventItemId)).toEqual([1, 2, 20, 30]);
  });

  it("counts roman sections past X. on, filing the arabic items under each", () => {
    const read = readLegistarAgenda([
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: "CALL TO ORDER" }),
      eventItem(2, { agendaSequence: 2, agendaNumber: "XIV.", title: "CURRENT BUSINESS" }),
      eventItem(3, { agendaSequence: 3, agendaNumber: "16.", title: "Resolution No. 2026-86", matterId: 8 }),
      eventItem(4, { agendaSequence: 4, agendaNumber: "XV.", title: "PUBLIC HEARINGS" }),
      eventItem(5, { agendaSequence: 5, agendaNumber: "17.", title: "Block Grant Report", matterId: 9 }),
      eventItem(6, { agendaSequence: 6, agendaNumber: null, title: "ADJOURNMENT" }),
    ]);
    expect(read.map((entry) => [entry.title, entry.section])).toEqual([
      ["CALL TO ORDER", null],
      ["Resolution No. 2026-86", "CURRENT BUSINESS"],
      ["Block Grant Report", "PUBLIC HEARINGS"],
      ["ADJOURNMENT", null],
    ]);
  });

  it("files a heading's roman-numbered entries under it when their count runs into no labelled section", () => {
    const read = readLegistarAgenda([
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: "CALL TO ORDER" }),
      eventItem(2, { agendaSequence: 2, agendaNumber: null, title: "STUDY SESSION ITEMS" }),
      eventItem(3, { agendaSequence: 3, agendaNumber: "XIV.", title: "Parking Study", matterId: 8 }),
      eventItem(4, { agendaSequence: 4, agendaNumber: "XV.", title: "Water Study", matterId: 9 }),
    ]);
    expect(read.map((entry) => entry.section)).toEqual([null, "STUDY SESSION ITEMS", "STUDY SESSION ITEMS"]);
  });

  it("reads bulleted entries as siblings filed under the heading over them", () => {
    const read = readLegistarAgenda([
      eventItem(1, { agendaSequence: 1, agendaNumber: null, title: "CALL TO ORDER" }),
      eventItem(2, { agendaSequence: 2, agendaNumber: null, title: "COMMITTEE REPORTS" }),
      eventItem(3, { agendaSequence: 3, agendaNumber: "•", title: "Report from the Library Board" }),
      eventItem(4, { agendaSequence: 4, agendaNumber: "•", title: "Report from the Water Board" }),
    ]);
    expect(read.map((entry) => [entry.title, entry.section])).toEqual([
      ["CALL TO ORDER", null],
      ["Report from the Library Board", "COMMITTEE REPORTS"],
      ["Report from the Water Board", "COMMITTEE REPORTS"],
    ]);
  });
});
