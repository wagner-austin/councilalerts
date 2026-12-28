import { describe, expect, it } from "vitest";

import { packetOutlineItemDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import type { PacketOutlineDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import {
  adoptBySeries,
  adoptByTitle,
  adoptLeftovers,
  adoptPrintedEntries,
} from "../../../src/parsers/agenda-pdf/packet-orphans.js";
import { placeNodes } from "../../../src/parsers/agenda-pdf/packet-shape.js";
import type { PacketItemDocuments } from "../../../src/parsers/agenda-pdf/packet-shape.js";
import { item, mark, rows } from "./_outline.js";

const OUTLINE = [
  mark("6.3 - 1 - SMP Agreement.pdf", 75),
  mark("6.3 - 1 - SMP Agreement Compressed.pdf", 101, [
    mark("C13242_City of Laguna Woods", 75),
    mark("Exhibit A - 1 - SMP Plan Form - Signed", 84, [mark("Exhibit A - Attachment 1 - SMP Guidelines", 88)]),
    mark("Exhibit B - Drug Free Workplace Act of 1988", 98),
  ]),
  mark("Written Comments Received", 106, [mark("Comment of a resident", 107)]),
];

describe("adoptLeftovers", () => {
  it("gives the item holding a document every leftover bookmarked under it, and leaves the rest", () => {
    const { documents, unplaced } = packetOutlineItemDocuments(OUTLINE, 110, 7, [item("6.3", "Senior Mobility Program")], []);
    expect(rows(documents, 0)).toEqual({
      reports: [["6.3 - 1 - SMP Agreement.pdf", 75, 83]],
      exhibits: [
        ["Exhibit A - 1 - SMP Plan Form - Signed", 84, 97],
        ["Exhibit B - Drug Free Workplace Act of 1988", 98, 100],
        ["6.3 - 1 - SMP Agreement Compressed.pdf", 101, 105],
      ],
    });
    expect(unplaced).toEqual(["Written Comments Received"]);
  });

  it("adopts a leftover by an ancestor further up when its parent is held by no item", () => {
    const shape = { nodes: placeNodes(OUTLINE), pageCount: 110, coverPages: [] };
    const nested = shape.nodes.filter((node) => node.title.startsWith("Exhibit A - Attachment 1"));
    const held = new Map([[0, { reports: [{ title: "6.3 - 1 - SMP Agreement Compressed.pdf", pages: { first: 101, last: 105 } }], exhibits: [] }]]);
    const { documents, rest } = adoptLeftovers(shape, held, nested, [new Set(["6.3"])]);
    expect(rest).toEqual([]);
    expect(documents.get(0)?.exhibits.map((d) => [d.title, d.pages.first])).toEqual([["Exhibit A - Attachment 1 - SMP Guidelines", 88]]);
  });
});

describe("adoptLeftovers under a section's bookmark", () => {
  const warrants = mark("A. Warrants", 8, [mark("Agenda Report", 8), mark("Warrants", 9)]);
  const rollCall = mark("B. Roll Call", 33, [mark("Agenda Report", 33)]);
  const consent = mark("10. CONSENT CALENDAR", 1, [mark("A. Approval of Minutes", 34)]);
  const WARRANTS = { numbers: ["A", "9A"], title: "Warrants (Finance)", reportNames: [], text: "" };
  const MINUTES = { numbers: ["A", "10A"], title: "Approval of Minutes (City Clerk)", reportNames: [], text: "" };

  it("gives the section's one item the leftover bound beside its documents", () => {
    const { documents, unplaced } = packetOutlineItemDocuments([mark("9. WARRANTS", 1, [warrants, rollCall]), consent], 40, 7, [WARRANTS, MINUTES], []);
    expect(rows(documents, 0)?.exhibits).toEqual([
      ["Warrants", 9, 32],
      ["B. Roll Call", 33, 33],
    ]);
    expect(unplaced).toEqual([]);
  });

  it("gives it to an item whose own bookmark is the document beside it", () => {
    const bare = mark("A. Warrants", 8);
    const { documents, unplaced } = packetOutlineItemDocuments([mark("9. WARRANTS", 1, [bare, rollCall]), consent], 40, 7, [WARRANTS, MINUTES], []);
    expect(rows(documents, 0)?.exhibits.map(([title]) => title)).toContain("B. Roll Call");
    expect(unplaced).toEqual([]);
  });

  function leftAfter(section: string, held: ReadonlyMap<number, PacketItemDocuments>, itemNumbers: readonly ReadonlySet<string>[]): readonly string[] {
    const shape = { nodes: placeNodes([mark(section, 1, [warrants, rollCall]), consent]), pageCount: 40, coverPages: [] };
    const leftovers = shape.nodes.filter((node) => node.title === "B. Roll Call");
    return adoptLeftovers(shape, held, leftovers, itemNumbers).rest.map((node) => node.title);
  }

  const register = (title: string, first: number): PacketItemDocuments => ({ reports: [{ title, pages: { first, last: first } }], exhibits: [] });
  const SECTIONS = [new Set(["a", "9a"]), new Set(["a", "10a"])];

  it("gives it to no item when the agenda numbers two in the section, or the section's bookmark numbers none", () => {
    const held = new Map([[0, register("Agenda Report", 8)]]);
    expect(leftAfter("9. WARRANTS", held, [...SECTIONS, new Set(["c", "9c"])])).toEqual(["B. Roll Call"]);
    expect(leftAfter("WARRANTS", held, SECTIONS)).toEqual(["B. Roll Call"]);
    expect(leftAfter("9. WARRANTS", held, SECTIONS)).toEqual([]);
  });

  it("gives it to no item when no document beside it is held, two items hold them, or the holder is not the section's", () => {
    expect(leftAfter("9. WARRANTS", new Map(), SECTIONS)).toEqual(["B. Roll Call"]);
    const two = new Map([
      [0, register("Agenda Report", 8)],
      [1, register("Warrants", 9)],
    ]);
    expect(leftAfter("9. WARRANTS", two, SECTIONS)).toEqual(["B. Roll Call"]);
    expect(leftAfter("9. WARRANTS", new Map([[1, register("Warrants", 9)]]), SECTIONS)).toEqual(["B. Roll Call"]);
  });
});

describe("adoptBySeries", () => {

  const SERIES = [
    mark("CC AGD 05-21-2024 Special", 2),
    mark("Written Comments Received", 4),
    mark("(1) SR - Tina Pacific ENA Termination-c1 (002) 05-21-2024", 5),
    mark("(4) Attachment C - Tina Pacific ENA Termination 05-21-2024", 57),
    mark("(5) Attachment D - Tina Pacific ENA Termination 05-21-2024", 103),
    mark("Minutes of the Regular Meeting", 104),
  ];
  const held = (title: string, first: number, last: number): PacketItemDocuments => ({ reports: [{ title, pages: { first, last } }], exhibits: [] });
  const READ_SERIES: PacketOutlineDocuments = {
    documents: new Map([
      [0, held("Minutes of the Regular Meeting of May 7", 100, 102)],
      [8, held("(1) SR - Tina Pacific ENA Termination-c1 (002) 05-21-2024", 5, 56)],
    ]),
    sections: [],
    leading: [],
    unplaced: [
      "Written Comments Received",
      "(4) Attachment C - Tina Pacific ENA Termination 05-21-2024",
      "(5) Attachment D - Tina Pacific ENA Termination 05-21-2024",
      "No such bookmark",
    ],
  };

  it("gives a document named as one item's held document is to that item, and leaves the rest unplaced", () => {
    const read = adoptBySeries(SERIES, 110, [], 3, READ_SERIES);
    expect(read.documents.get(8)?.exhibits.map((d) => [d.title.slice(0, 16), d.pages.first, d.pages.last])).toEqual([
      ["(4) Attachment C", 57, 102],
      ["(5) Attachment D", 103, 103],
    ]);
    expect(read.documents.get(0)).toEqual(READ_SERIES.documents.get(0));
    expect(read.unplaced).toEqual(["Written Comments Received", "No such bookmark"]);
  });

  it("gives a document named as two items' documents are to neither", () => {
    const twice: PacketOutlineDocuments = {
      ...READ_SERIES,
      documents: new Map([...READ_SERIES.documents, [9, held("Tina Pacific Termination Notice", 2, 3)]]),
    };
    expect(adoptBySeries(SERIES, 110, [], 3, twice).unplaced).toEqual(READ_SERIES.unplaced);
  });
});

describe("adoptPrintedEntries", () => {

  const REORGANIZATION = [
    mark("Agenda Packet", 1, [
      mark("CITY COUNCIL REORGANIZATION", 2, [
        mark("2958 : Certification of the General Municipal Election", 2, [
          mark("Printout: 2958 : Certification of the General Municipal Election", 9),
        ]),
        mark("2959 : Recognition of Outgoing Council Member", 2, [
          mark("Printout: 2959 : Recognition of Outgoing Council Member", 21),
          mark("a. Proposed Resolution Recognizing the Service of Council Member Don Sedgwick", 22),
        ]),
      ]),
    ]),
    mark("Appendix", 9, [
      mark("2958 : Certification of the General Municipal Election", 9, [mark("a · Proposed Resolution - Certification of Election", 11)]),
      mark("2959 : Recognition of Outgoing Council Member", 21, [
        mark("a · Proposed Resolution Recognizing the Service of Council Member Don Sedgwick", 22),
      ]),
      mark("2960 : Resolution of Commendation, David Wheeler, Mayor", 24),
      mark("2961 : Appointment of Mayor Pro Tempore", 26),
      mark("2962 : Oaths", 27),
    ]),
    mark("Written Comments Received", 28),
  ];
  const READ: PacketOutlineDocuments = {
    documents: new Map([
      [0, { reports: [{ title: "2958 : Certification of the General Municipal Election", pages: { first: 9, last: 10 } }], exhibits: [] }],
    ]),
    sections: [],
    leading: [],
    unplaced: [
      "Printout: 2959 : Recognition of Outgoing Council Member",
      "a. Proposed Resolution Recognizing the Service of Council Member Don Sedgwick",
      "2959 : Recognition of Outgoing Council Member",
      "2961 : Appointment of Mayor Pro Tempore",
      "2962 : Oaths",
      "Written Comments Received",
    ],
  };
  const REORGANIZED =
    "Certification of the General Municipal Election Held on November 8, 2022 Recommendation: That the City Council receive " +
    "and file the Certificate of Results. Recognition of Outgoing Council Member Recommendation: That the City Council adopt a Resolution.";
  const CONTINUED = "Appointment of Mayor Pro Tempore Recommendation: That the City Council nominate and appoint a Mayor Pro Tempore. Oaths";

  it("gives an unnumbered item each keyed document its text prints, the bookmarks under it as exhibits, and leaves the rest", () => {
    const read = adoptPrintedEntries(REORGANIZATION, 30, [], 8, [REORGANIZED, "", CONTINUED], READ);
    expect([rows(read.documents, 0), rows(read.documents, 2), read.unplaced]).toEqual([
      {
        reports: [
          ["2958 : Certification of the General Municipal Election", 9, 10],
          ["2959 : Recognition of Outgoing Council Member", 21, 21],
        ],
        exhibits: [["a · Proposed Resolution Recognizing the Service of Council Member Don Sedgwick", 22, 23]],
      },
      { reports: [["2961 : Appointment of Mayor Pro Tempore", 26, 26]], exhibits: [] },
      ["2962 : Oaths", "Written Comments Received"],
    ]);
  });

  it("gives a document to no item when two print it, none does, or it is no keyed entry", () => {
    const twice = adoptPrintedEntries(REORGANIZATION, 30, [], 8, [REORGANIZED, REORGANIZED, ""], READ);
    const none = adoptPrintedEntries(REORGANIZATION, 30, [], 8, ["", "", ""], READ);
    const unkeyed = adoptPrintedEntries(REORGANIZATION, 30, [], 8, ["Written Comments Received", "", ""], READ);
    expect([twice.unplaced, none.unplaced, unkeyed.unplaced]).toEqual([READ.unplaced, READ.unplaced, READ.unplaced]);
  });
});

describe("adoptByTitle", () => {

  const PACKET = [
    mark("CDBG Action Plan Amendments", 75),
    mark("APPROVE $2.0 MILLION APPROPRIATION FOR ADDITIONAL PAYMENT TO CALPERS", 102),
    mark("Proposed 2021 Legislative Platform", 105),
  ];

  it("gives an item holding nothing the bookmark bound out of order that repeats its title", () => {
    const items = [
      item("4.", "CDBG Action Plan Amendments"),
      item("5.", "Proposed 2021 Legislative Platform"),
      item("6.", "APPROVE $2.0 MILLION APPROPRIATION FOR ADDITIONAL PAYMENT TO CALPERS"),
    ];
    const { documents, unplaced } = packetOutlineItemDocuments(PACKET, 122, 74, items, []);
    expect([rows(documents, 1), unplaced]).toEqual([{ reports: [["Proposed 2021 Legislative Platform", 105, 122]], exhibits: [] }, []]);
  });

  it("gives the bookmark to no item when two items carry the title, the one item holds a document, or it is procedural", () => {
    const shape = { nodes: placeNodes(PACKET), pageCount: 122, coverPages: [] };
    const leftover = shape.nodes.filter((node) => node.title === "Proposed 2021 Legislative Platform");
    const titled = { title: "proposed 2021 legislative platform", listsReport: false };
    const procedural = shape.nodes.filter((node) => node.title === "CDBG Action Plan Amendments");
    const held = new Map([[0, { reports: [{ title: "Earlier", pages: { first: 70, last: 74 } }], exhibits: [] }]]);
    expect([
      adoptByTitle(shape, new Map(), leftover, [titled, titled]).rest.length,
      adoptByTitle(shape, held, leftover, [titled]).rest.length,
      adoptByTitle(shape, new Map(), [...procedural.map((node) => ({ ...node, title: "Roll Call" }))], [
        { title: "roll call", listsReport: false },
      ]).rest.length,
      adoptByTitle(shape, new Map(), [...procedural.map((node) => ({ ...node, title: "Roll Call" }))], [
        { title: "roll call", listsReport: true },
      ]).rest.length,
    ]).toEqual([1, 1, 1, 0]);
  });
});
