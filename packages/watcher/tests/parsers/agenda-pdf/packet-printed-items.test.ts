import { describe, expect, it } from "vitest";

import type { PacketOutlineDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import { placeByPrintedItem } from "../../../src/parsers/agenda-pdf/packet-printed-items.js";
import { mark } from "./_outline.js";

const OUTLINE = [
  mark("Second reading of Ordinance No. 2915", 290),
  mark("COVID-19 update", 298),
  mark("Affidavit of Posting", 310),
];

const PAGES: ReadonlyMap<number, string> = new Map([
  [290, "Agenda Item - 4.b. City of Garden Grove INTER-DEPARTMENT MEMORANDUM Subject: Second reading of Ordinance No. 2915"],
  [298, "Agenda Item - 5.a. City of Garden Grove INTER-DEPARTMENT MEMORANDUM To: Mayor and City Council From: Scott C. Stiles"],
  [310, "AFFIDAVIT OF POSTING I declare under penalty of perjury"],
]);

const READ: PacketOutlineDocuments = {
  documents: new Map([[0, { reports: [{ title: "Second reading of Ordinance No. 2915", pages: { first: 290, last: 297 } }], exhibits: [] }]]),
  sections: [],
  leading: [],
  unplaced: ["COVID-19 update", "Affidavit of Posting"],
};

const NO_TITLES: readonly string[] = [];

function rows(read: PacketOutlineDocuments): readonly (readonly [number, string, number, number])[] {
  return [...read.documents].flatMap(([index, held]) =>
    held.reports.map((report) => [index, report.title, report.pages.first, report.pages.last] as const),
  );
}

describe("placeByPrintedItem", () => {
  it("gives a document to the one item its first page prints, and leaves a page that prints none", () => {
    const placed = placeByPrintedItem(OUTLINE, 312, [], PAGES, [["4.b"], ["5.a"]], NO_TITLES, READ);
    expect(rows(placed)).toEqual([
      [0, "Second reading of Ordinance No. 2915", 290, 297],
      [1, "COVID-19 update", 298, 309],
    ]);
    expect(placed.unplaced).toEqual(["Affidavit of Posting"]);
  });

  it("adds the document to what its item already holds, in page order", () => {
    const placed = placeByPrintedItem(OUTLINE, 312, [], PAGES, [["5.a"]], NO_TITLES, {
      ...READ,
      documents: new Map([[0, { reports: [{ title: "Financial Update", pages: { first: 300, last: 309 } }], exhibits: [] }]]),
    });
    expect(rows(placed)).toEqual([
      [0, "COVID-19 update", 298, 309],
      [0, "Financial Update", 300, 309],
    ]);
  });

  it("leaves a document whose printed number no item goes by, or two items do", () => {
    expect(placeByPrintedItem(OUTLINE, 312, [], PAGES, [["4.b"], ["6.a"]], NO_TITLES, READ).unplaced).toEqual(READ.unplaced);
    expect(placeByPrintedItem(OUTLINE, 312, [], PAGES, [["5.a"], ["5.a"]], NO_TITLES, READ).unplaced).toEqual(READ.unplaced);
  });

  it("gives a document bookmarked for a run of items to every item in it (Laguna Woods's 2024-12-11 appointments)", () => {
    const outline = [mark("11.1 - AR Mayor and Mayor Pro Tem", 40), mark("Items 11.2-11.10 - City Council Appointments", 44)];
    const pages: ReadonlyMap<number, string> = new Map([
      [40, "City of Laguna Woods Agenda Report"],
      [44, "City of Laguna Woods Agenda Report"],
    ]);
    const read: PacketOutlineDocuments = { documents: new Map(), sections: [], leading: [], unplaced: ["Items 11.2-11.10 - City Council Appointments"] };
    const items = [["11.1"], ["11.2"], ["11.3"], ["11.10"], ["12.1"]];
    const placed = placeByPrintedItem(outline, 50, [], pages, items, NO_TITLES, read);
    expect(rows(placed).map(([index, title, first]) => [index, title.slice(0, 9), first])).toEqual([
      [1, "Items 11.", 44],
      [2, "Items 11.", 44],
      [3, "Items 11.", 44],
    ]);
    expect(placed.unplaced).toEqual([]);

    expect(placeByPrintedItem(outline, 50, [], pages, [["11.2"], ["11.3"]], NO_TITLES, read).unplaced).toEqual(read.unplaced);
    expect(placeByPrintedItem(outline, 50, [], pages, [["11.10"], ["11.2"]], NO_TITLES, read).unplaced).toEqual(read.unplaced);
  });

  it("gives no item a bookmark that is a number or a run and nothing else (Fountain Valley's 2022-04-05 parts)", () => {

    const outline = [mark("1", 6), mark("2", 288), mark("3-5", 400)];
    const pages: ReadonlyMap<number, string> = new Map([
      [6, ""],
      [288, ""],
      [400, ""],
    ]);
    const read: PacketOutlineDocuments = { documents: new Map(), sections: [], leading: [], unplaced: ["1", "2", "3-5"] };
    const items = Array.from({ length: 8 }, (_, index) => [`${String(index + 1)}.`]);
    const placed = placeByPrintedItem(outline, 500, [], pages, items, NO_TITLES, read);
    expect([rows(placed), placed.unplaced]).toEqual([[], ["1", "2", "3-5"]]);
  });

  it("gives a document to the one item whose title its first page's subject opens with (Fountain Valley's 2022-02-15 item 7)", () => {
    const outline = [mark("FY21/22 Mid-Year Budget Review", 67), mark("Police Department Staffing", 86)];
    const pages: ReadonlyMap<number, string> = new Map([
      [67, "CITY OF FOUNTAIN VALLEY CITY COUNCIL COUNCIL ACTION REQUEST SUBJECT : FY21/22 Mid-Year Budget Review"],
      [
        86,
        "CITY OF FOUNTAIN VALLEY CITY COUNCIL COUNCIL ACTION REQUEST To: Honorable Mayor and Agenda Date: February 15, 2022 " +
          "Members of the City Council SUBJECT : Approval to Permit the City Manager to Temporarily Authorize an Increase to " +
          "Sworn FTE Personnel Allocations From 64 to 65 Under Specific Conditions EXECUTIVE SUMMARY: The Police Department",
      ],
    ]);
    const read: PacketOutlineDocuments = {
      documents: new Map([[0, { reports: [{ title: "FY21/22 Mid-Year Budget Review", pages: { first: 67, last: 85 } }], exhibits: [] }]]),
      sections: [],
      leading: [],
      unplaced: ["Police Department Staffing"],
    };
    const titles = [
      "FY21/22 Mid-Year Budget Review – Presentation by Jennifer Mendoza, Finance Director",
      "Approval to Permit the City Manager to Temporarily Authorize an Increase to Sworn FTE Personnel Allocations from 64 to 65 " +
        "Under Specific Conditions – Presentation by Matt Sheppard, Police Chief",
      "COMMITTEE, COMMISSION AND BOARD APPOINTMENTS–2022",
    ];
    const numbers = [["6."], ["7."], ["8."]];
    const placed = placeByPrintedItem(outline, 90, [], pages, numbers, titles, read);
    expect([rows(placed), placed.unplaced]).toEqual([
      [
        [0, "FY21/22 Mid-Year Budget Review", 67, 85],
        [1, "Police Department Staffing", 86, 90],
      ],
      [],
    ]);

    const twins = [titles[0] ?? "", titles[1] ?? "", titles[1] ?? ""];
    const short = ["FY21/22 Budget", "Approval", "Appointments"];
    const late = new Map([[86, `${"x ".repeat(400)}SUBJECT : ${titles[1] ?? ""}`]]);
    const none = new Map([[86, "CITY OF FOUNTAIN VALLEY Exhibit A"]]);
    for (const [given, own] of [
      [pages, twins],
      [pages, short],
      [late, titles],
      [none, titles],
    ] as const) {
      expect(placeByPrintedItem(outline, 90, [], given, numbers, own, read).unplaced).toEqual(read.unplaced);
    }
  });

  it("gives two bookmarks of one title their own pages (Fountain Valley's 2020-05-12 budget workshop, bound twice)", () => {

    const outline = [mark("2020/21 Budget Workshop", 6), mark("2020/21 Budget Workshop", 19), mark("HOME IMPROVEMENT PROGRAM POLICY AMENDMENT", 123)];
    const opening = "CITY OF FOUNTAIN VALLEY CITY COUNCIL COUNCIL ACTION REQUEST To: Honorable Mayor SUBJECT: 2020/21 Budget Workshop";
    const pages: ReadonlyMap<number, string> = new Map([
      [6, opening],
      [19, opening],
    ]);
    const read: PacketOutlineDocuments = {
      documents: new Map(),
      sections: [],
      leading: [],
      unplaced: ["2020/21 Budget Workshop", "2020/21 Budget Workshop", "HOME IMPROVEMENT PROGRAM POLICY AMENDMENT"],
    };
    const titles = ["2020/21 Budget Workshop", "Home Improvement Program Policy Amendment"];
    const placed = placeByPrintedItem(outline, 140, [], pages, [["1."], ["4."]], titles, read);
    expect([rows(placed), placed.unplaced]).toEqual([
      [
        [0, "2020/21 Budget Workshop", 6, 18],
        [0, "2020/21 Budget Workshop", 19, 122],
      ],
      ["HOME IMPROVEMENT PROGRAM POLICY AMENDMENT"],
    ]);

    const joined = placeByPrintedItem(outline, 140, [], pages, [["1."], ["4."]], titles, {
      ...read,
      documents: new Map([[0, { reports: [{ title: "2020/21 Budget Workshop", pages: { first: 6, last: 18 } }], exhibits: [] }]]),
      unplaced: ["2020/21 Budget Workshop"],
    });
    expect([rows(joined), joined.unplaced]).toEqual([
      [
        [0, "2020/21 Budget Workshop", 6, 18],
        [0, "2020/21 Budget Workshop", 19, 122],
      ],
      [],
    ]);
  });

  it("leaves a title no bookmark past the agenda carries", () => {
    const placed = placeByPrintedItem(OUTLINE, 312, [], new Map([[290, "Agenda Item - 5.a. memo"]]), [["5.a"]], NO_TITLES, READ);
    expect(placed.unplaced).toEqual(READ.unplaced);
  });
});
