import { describe, expect, it } from "vitest";

import { packetOutlineItemDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import { item, mark, rows } from "./_outline.js";

describe("packetOutlineItemDocuments: what the packet carries for no item", () => {
  it("holds a document numbered as its section on the section, every one so numbered (Laguna Woods's shared consent memo)", () => {
    const { sections, unplaced } = packetOutlineItemDocuments(
      [
        mark("Agenda", 1),
        mark("6.1 - City Treasurer's Report", 25),
        mark("7.0 - Consent Calendar Summary", 33),
        mark("7.0 - Consent Calendar Summary Errata", 37),
        mark("7.1 - City Council Minutes", 39),
        mark("Written Comments Received", 45),
      ],
      48,
      16,
      [item("6.1", "City Treasurer's Report"), item("7.1", "City Council Minutes")],
      [],
    );

    expect(
      sections.map((section) => [section.number, section.firstItem, section.documents.reports.map((d) => [d.title, d.pages.first, d.pages.last])]),
    ).toEqual([
      [
        "7.0",
        1,
        [
          ["7.0 - Consent Calendar Summary", 33, 36],
          ["7.0 - Consent Calendar Summary Errata", 37, 38],
        ],
      ],
    ]);
    expect(unplaced).toEqual(["Written Comments Received"]);
  });

  it("joins no item to a bookmark inside approved minutes (Los Alamitos's 2021-01-19 agenda, file 1204)", () => {

    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("01-19-21-Agenda", 1),
        mark("09-Warrants", 6),
        mark("10A-Draft Minutes", 23, [
          mark("CC MINS  12-14-20", 23, [
            mark("8. ITEMS FROM THE CITY MANAGER", 25),
            mark("A. Approval of Minutes         (City Clerk)", 25),
          ]),
          mark("CC MINS 12-21-20-Special", 32),
        ]),
        mark("10B-Budget Calendar", 35),
      ],
      36,
      5,
      [
        { numbers: ["8"], title: "ITEMS FROM THE CITY MANAGER", reportNames: [], text: "" },
        { numbers: ["9"], title: "WARRANTS", reportNames: [], text: "" },
        { numbers: ["A", "10A"], title: "Approval of Minutes (City Clerk)", reportNames: [], text: "" },
        { numbers: ["B", "10B"], title: "2021 Budget Calendar (Finance)", reportNames: [], text: "" },
      ],
      [],
    );
    expect([0, 1, 2, 3].map((index) => rows(documents, index))).toEqual([
      null,
      { reports: [["09-Warrants", 6, 22]], exhibits: [] },
      {
        reports: [],
        exhibits: [
          ["CC MINS  12-14-20", 23, 31],
          ["CC MINS 12-21-20-Special", 32, 34],
        ],
      },
      { reports: [["10B-Budget Calendar", 35, 36]], exhibits: [] },
    ]);
    expect(unplaced).toEqual([]);
  });

  it("holds as the meeting's a document bound first that shares words only with a procedural entry (Laguna Woods's 2026-08-12 guide)", () => {
    const { leading, unplaced } = packetOutlineItemDocuments(
      [mark("Guide to Public Participation", 9), mark("7.1 - AR City Hall Refurbishment and Safety Project", 11)],
      20,
      8,
      [
        item("", "PUBLIC COMMENTS ON NON-AGENDA ITEMS"),
        item("7.1", "City Hall Refurbishment and Safety Project: Phase 4 (Elevator)"),
      ],
      [],
    );
    expect(leading.map((document) => [document.title, document.pages.first, document.pages.last])).toEqual([
      ["Guide to Public Participation", 9, 10],
    ]);
    expect(unplaced).toEqual([]);
  });

  it("names a document numbered as a section the meeting has no item in", () => {
    const { sections, unplaced } = packetOutlineItemDocuments(
      [mark("6.1 - City Treasurer's Report", 25), mark("7.0 - Consent Calendar Summary", 33), mark("8.1 - City Council Minutes", 39)],
      48,
      16,
      [item("6.1", "City Treasurer's Report"), item("8.1", "City Council Minutes")],
      [],
    );
    expect(sections).toEqual([]);
    expect(unplaced).toEqual(["7.0 - Consent Calendar Summary"]);
  });

  it("names no section that holds items, even one opening on its own cover page", () => {
    const { unplaced } = packetOutlineItemDocuments(
      [mark("CONSENT CALENDAR", 5, [mark("1. Warrants", 6), mark("2. Minutes", 8)]), mark("PUBLIC HEARINGS", 10, [mark("3. Zoning", 10)])],
      12,
      4,
      [item("1.", "Warrants"), item("2.", "Minutes"), item("3.", "Zoning")],
      [],
    );
    expect(unplaced).toEqual([]);
  });

  it("names only the outermost of a document no item holds", () => {
    const { unplaced } = packetOutlineItemDocuments(
      [mark("1. Warrants", 5), mark("Written Comments", 7, [mark("Letter 1", 7), mark("Letter 2", 8)])],
      9,
      4,
      [item("1.", "Warrants")],
      [],
    );
    expect(unplaced).toEqual(["Written Comments"]);
  });

  it("names no bookmark that opens a page of a document held for an item", () => {
    const { unplaced } = packetOutlineItemDocuments(
      [mark("3. Housing Element", 10, [mark("Staff Report", 10), mark("Draft Element", 12, [mark("Chapter 2", 20)])])],
      30,
      4,
      [item("3.", "Housing Element")],
      [],
    );
    expect(unplaced).toEqual([]);
  });

  it("names no bookmark of a second outline over the same pages (Laguna Hills's printout tree)", () => {
    const { unplaced } = packetOutlineItemDocuments(
      [
        mark("4.4 – 3378 : Warrant Register", 22, [mark("4.4.a – Warrant Register", 23)]),
        mark("Printout: 3378 : Warrant Register", 22, [mark("a. Warrant Register", 23)]),
      ],
      29,
      8,
      [item("4.4", "Warrant Register")],
      [],
    );
    expect(unplaced).toEqual([]);
  });

  it("holds a repeated bookmark whose pages follow the one the item took as that item's next document", () => {

    const { documents, unplaced } = packetOutlineItemDocuments([mark("1. Warrants", 7), mark("1. Warrants", 9)], 10, 6, [
      item("1.", "Warrants"),
    ], []);
    expect(rows(documents, 0)).toEqual({ reports: [["1. Warrants", 7, 8]], exhibits: [["1. Warrants", 9, 10]] });
    expect(unplaced).toEqual([]);
  });

  it("names a bookmark past the agenda that a section's number opens and no item goes by", () => {
    const { unplaced } = packetOutlineItemDocuments([mark("1. Warrants", 7), mark("2. Warrants", 9)], 10, 6, [
      item("1.", "Warrants"),
    ], []);
    expect(unplaced).toEqual(["2. Warrants"]);
  });
});
