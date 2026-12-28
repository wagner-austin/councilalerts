import { describe, expect, it } from "vitest";

import type { AgendaPdfItem } from "../../../src/parsers/agenda-pdf/itemize.js";
import type { PacketOutlineDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import { placeOnSoleItem } from "../../../src/parsers/agenda-pdf/packet-sole-item.js";
import { mark } from "./_outline.js";

function printed(number: string, title: string, section: string | null = null): AgendaPdfItem {
  return { number, title, section, sectionNumber: null, description: null, firstLine: 0, titleLastLine: 0, lastLine: 0 };
}

const ITEMS = [
  printed("", "CALL TO ORDER 4:30 p.m."),
  printed("", "CITY COUNCIL ROLL CALL"),
  printed("", "PUBLIC COMMENTS (Scheduled Matters Only)"),
  printed("1.", "Waive Bidding Requirements Per FVMC 2.36.070(2) and Approve a Contract with City Net", "ADMINISTRATIVE ITEMS"),
  printed("", "CALL TO ORDER Immediately Following Open Session"),
  printed("", "• PUBLIC EMPLOYEE APPOINTMENT"),
  printed("", "ADJOURN THE SPECIAL MEETING OF THE CITY COUNCIL"),
];

const OUTLINE = [
  mark("2-23-2022 Special Meeting Agenda", 1, [mark("CITY COUNCIL", 1)]),
  mark("City Net CAR", 3, [mark("CITY OF FOUNTAIN VALLEY", 3)]),
  mark("CN-FountainValleyOEcontract(3.1.22-6.30.23term)", 6),
];

const UNPLACED: PacketOutlineDocuments = {
  documents: new Map(),
  sections: [],
  leading: [],
  unplaced: ["City Net CAR", "CN-FountainValleyOEcontract(3.1.22-6.30.23term)"],
};

function rows(read: PacketOutlineDocuments): readonly (readonly [number, string, number, number])[] {
  return [...read.documents].flatMap(([index, held]) =>
    held.reports.map((report) => [index, report.title, report.pages.first, report.pages.last] as const),
  );
}

describe("placeOnSoleItem", () => {
  it("gives every unplaced document to the one numbered item outside the closed session", () => {
    const placed = placeOnSoleItem(OUTLINE, 30, [], 2, ITEMS, UNPLACED);
    expect(rows(placed)).toEqual([
      [3, "City Net CAR", 3, 5],
      [3, "CN-FountainValleyOEcontract(3.1.22-6.30.23term)", 6, 30],
    ]);
    expect(placed.unplaced).toEqual([]);
  });

  it("reads the one unnumbered item when the agenda numbers none, a closed session's by its section", () => {
    const unnumbered = [
      printed("", "CALL TO ORDER"),
      printed("", "CITY COUNCIL VACANCY APPLICATIONS"),
      printed("", "Existing litigation: one case", "CLOSED SESSION"),
    ];
    expect(rows(placeOnSoleItem(OUTLINE, 30, [], 2, unnumbered, UNPLACED)).map(([index]) => index)).toEqual([1, 1]);
  });

  it("takes each unplaced title once and never a bookmark on the agenda's pages", () => {
    const repeated = [mark("City Net CAR", 2), ...OUTLINE.slice(1), mark("City Net CAR", 20)];
    expect(rows(placeOnSoleItem(repeated, 30, [], 2, ITEMS, UNPLACED)).map(([, title, first]) => [title, first])).toEqual([
      ["City Net CAR", 3],
      ["CN-FountainValleyOEcontract(3.1.22-6.30.23term)", 6],
    ]);
  });

  it("adds the unplaced documents to what the join placed on the sole item, in page order", () => {

    const declared: PacketOutlineDocuments = {
      ...UNPLACED,
      documents: new Map([[3, { reports: [{ title: "Declaration", pages: { first: 28, last: 30 } }], exhibits: [] }]]),
    };
    const placed = placeOnSoleItem(OUTLINE, 30, [], 2, ITEMS, declared);
    expect(rows(placed)).toEqual([
      [3, "City Net CAR", 3, 5],
      [3, "CN-FountainValleyOEcontract(3.1.22-6.30.23term)", 6, 30],
      [3, "Declaration", 28, 30],
    ]);
    expect(placed.unplaced).toEqual([]);
  });

  it("changes nothing when anything is placed on another item, nothing is unplaced, or no one item can hold the documents", () => {
    const held: PacketOutlineDocuments = {
      ...UNPLACED,
      documents: new Map([[0, { reports: [{ title: "Earlier", pages: { first: 3, last: 5 } }], exhibits: [] }]]),
    };
    const section: PacketOutlineDocuments = {
      ...UNPLACED,
      sections: [{ number: "4", firstItem: 3, documents: { reports: [], exhibits: [] } }],
    };
    const none: PacketOutlineDocuments = { ...UNPLACED, unplaced: [] };
    const two = [...ITEMS, printed("2.", "Approve the Street Outreach Budget")];
    for (const [read, items] of [
      [held, ITEMS],
      [section, ITEMS],
      [none, ITEMS],
      [UNPLACED, two],
      [UNPLACED, [printed("", "CITY COUNCIL ROLL CALL"), printed("", "STUDY SESSION ON HOUSING")]],
    ] as const) {
      expect(placeOnSoleItem(OUTLINE, 30, [], 2, items, read)).toBe(read);
    }
  });
});
