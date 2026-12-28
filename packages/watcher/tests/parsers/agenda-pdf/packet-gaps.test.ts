import { describe, expect, it } from "vitest";

import { fillGaps } from "../../../src/parsers/agenda-pdf/packet-gaps.js";
import {
  identifiersOf,
  normalise,
  splitBookmarkTitle,
  tellingWords,
} from "../../../src/parsers/agenda-pdf/packet-join.js";
import { normaliseNumber } from "@councilalerts/civic-sources";
import type { BookmarkKey, ItemKey } from "../../../src/parsers/agenda-pdf/packet-join.js";

function itemKey(number: string, title: string, listsReport = false): ItemKey {
  const numbers = new Set(number === "" ? [] : [normaliseNumber(number)]);
  const normalised = normalise(title);
  return {
    numbers,
    unique: numbers,
    title: normalised,
    words: tellingWords(normalised),
    identifiers: identifiersOf(title),
    listsReport,
  };
}

function bookmarkKey(title: string): BookmarkKey {
  const split = splitBookmarkTitle(title);
  return { ...split, words: tellingWords(split.rest) };
}

const ITEMS = [
  itemKey("4.h.", "Receive and File the Fiscal Year 2022-23 Development Impact Fee Annual Report. (Action Item)"),
  itemKey("4.i.", "Receive and file minutes from the meeting held on November 14, 2023. (Action Item)"),
  itemKey("4.j.", "Receive and file warrants. (Action Item)"),
  itemKey("4.k.", "Approval to waive full reading of Ordinances listed. (Action"),
  itemKey(
    "4.l.",
    "Acceptance of City Project No. CP1316000/Federal Project No. CRAL 5328 (088) - Garden Grove Boulevard Rehabilitation",
  ),
  itemKey("5.a.", "Approve an Amendment to the Cooperative Agreement with Caltrans and award a construction contract"),
];

const ENDS: ReadonlyMap<number, number> = new Map([
  [0, 0],
  [5, 4],
]);

function marks(between: readonly string[]): readonly BookmarkKey[] {
  return [
    "Receive and File the Fiscal Year 2022-23 Development Impact Fee Annual Report",
    ...between,
    "Approve an Amendment to Cooperative Agreement and Award construction contract",
  ].map(bookmarkKey);
}

const FREE = new Set([1, 2, 3]);

describe("fillGaps", () => {
  it("pairs each free bookmark with the item its words or an identifier name, passing over 4.k", () => {
    const filled = fillGaps(ITEMS, marks(["Minutes", "Warrants", "Notice of Completion - Proj CP1316000"]), FREE, ENDS);
    expect([...filled]).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [4, 3],
      [5, 4],
    ]);
  });

  it("pairs a procedural entry only when the platform lists a report for it, as Los Alamitos's 2022-07-18 roll call", () => {

    const marks = ["A. Warrants", " Roll Call", "A. Approval of Minutes"].map(bookmarkKey);
    const ends: ReadonlyMap<number, number> = new Map([
      [0, 0],
      [2, 2],
    ]);
    const withReport = [itemKey("A.", "Warrants"), itemKey("", "Roll Call", true), itemKey("A.", "Approval of Minutes")];
    expect([...fillGaps(withReport, marks, new Set([1]), ends)]).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    const without = [itemKey("A.", "Warrants"), itemKey("", "Roll Call"), itemKey("A.", "Approval of Minutes")];
    expect([...fillGaps(without, marks, new Set([1]), ends)]).toEqual([
      [0, 0],
      [2, 2],
    ]);
  });

  it("leaves unpaired a bookmark that names no item there, and pairs the others", () => {
    const filled = fillGaps(ITEMS, marks(["Minutes", "Warrants", "Notice of Completion - 2023"]), FREE, ENDS);
    expect([...filled]).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [5, 4],
    ]);
  });

  it("pairs nothing in a gap that holds more free bookmarks than items", () => {
    const narrow = [ITEMS[0], ITEMS[1], ITEMS[5]].filter((item) => item !== undefined);
    const filled = fillGaps(narrow, marks(["Minutes", "Warrants", "Memo"]), FREE, new Map([[0, 0], [2, 4]]));
    expect([...filled]).toEqual([
      [0, 0],
      [2, 4],
    ]);
  });
});

describe("fillGaps: Garden Grove's archived packets", () => {
  it("pairs at the packet's end a bookmark that is one word with the one item of several that holds it", () => {

    const items = [
      itemKey("3.b.", "Receive and file the 2019 Annual Progress Report on the status of the General Plan. (Action Item)"),
      itemKey("3.c.", "Receive and file minutes from the meeting held on February 25, 2020. (Action Item)"),
      itemKey("3.d.", "Receive and file warrants. (Action Item)"),
      itemKey("4.", "MATTERS FROM THE MAYOR, CITY COUNCIL MEMBERS, AND CITY MANAGER"),
      itemKey("5.", "ADJOURNMENT"),
    ];
    const report = bookmarkKey("Receive and file the 2019 Annual Progress Report on the status of the General Plan");
    const joined = new Map([[0, 0]]);
    expect([...fillGaps(items, [report, bookmarkKey("Minutes"), bookmarkKey("Warrants")], new Set([1, 2]), joined)]).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);

    expect([...fillGaps(items, [report, bookmarkKey("Warrants 03.10.2020")], new Set([1]), joined)]).toEqual([[0, 0]]);
  });

  it("pairs at the packet's start a bookmark sharing two telling words, half of its own, past the oral communications", () => {

    const items = [
      itemKey("1.", "ORAL COMMUNICATIONS (to be held simultaneously with other"),
      itemKey(
        "2.a.",
        "Adoption of a Resolution of Commendation recognizing Sam Mercer on his retirement as Area General Manager for the Anaheim Marriott Suites and Embassy Suites by Hilton Anaheim South. (Action Item)",
      ),
      itemKey(
        "2.b.",
        "Approval of an agreement with Siemens Industries, Inc., to provide service to the Heating, Ventilation and Air Conditioning",
      ),
    ];
    const siemens = bookmarkKey("Contract with Siemens Industries Inc. to Service City HVAC Systems");
    const joined = new Map([[2, 1]]);
    expect([...fillGaps(items, [bookmarkKey("Resolution of commendation for Sam Mrecer"), siemens], new Set([0]), joined)]).toEqual([
      [1, 0],
      [2, 1],
    ]);

    expect([...fillGaps(items, [bookmarkKey("Commendation Letter"), siemens], new Set([0]), joined)]).toEqual([[2, 1]]);
  });

  it("shares a word with the longer words it opens", () => {

    const waiver = [
      itemKey("3.j.", "Receive and file warrants. (Action Item)"),
      itemKey("3.k.", "Approval to waive full reading of ordinances listed. (Action Item)"),
      itemKey(
        "4.a.",
        "Approval to participate in the 2023-2024 Office of Traffic Safety (OTS) Selective Traffic Enforcement Program (STEP). (Grant Amount: $370,000)(Action Item)",
      ),
    ];
    const step = bookmarkKey(
      "APPROVAL TO PARTICIPATE IN THE 2023-2024 OFFICE OF TRAFFIC SAFETY (OTS) SELECTIVE TRAFFIC ENFORCEMENT PROGRAM (STEP)",
    );
    expect([...fillGaps(waiver, [bookmarkKey("Warrants"), bookmarkKey("Waiver"), step], new Set([1]), new Map([[0, 0], [2, 2]]))]).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);

    const appointments = [
      itemKey("3.f.", "Receive and file warrants. (Action Item)"),
      itemKey("3.g.", "Approval to waive full reading of ordinances listed. (Action Item)"),
      itemKey(
        "4.a.",
        "Consideration to appoint to the City's Commissions, Committee, and Board (Action Item continued from the January 24, 2023, meeting.)",
      ),
      itemKey(
        "5.a.",
        "Receive and file the annual financial reports and auditor’s communication related to Fiscal Year 2021-22 annual audit",
      ),
    ];
    const audit = bookmarkKey(
      "Receive and file the annual financial reports and auditor's communication related to Fiscal Year 2021-22 annual audit",
    );
    expect(
      [...fillGaps(appointments, [bookmarkKey("Warrants"), bookmarkKey("Commission Appointments"), audit], new Set([1]), new Map([[0, 0], [3, 2]]))],
    ).toEqual([
      [0, 0],
      [2, 1],
      [3, 2],
    ]);
  });

  it("fills a gap of one item and one free bookmark sharing no word, as Fountain Valley's 2021-02-02 item 12", () => {
    const items = [
      itemKey("11.", "Approve the Janitorial Services Contract Amendment"),
      itemKey("12.", "Authorize the City Manager to Execute a Purchase Order for an Amount Not to Exceed $25,000"),
      itemKey("13.", "Receive and File the Treasurer's Report for December 2020"),
    ];
    const lone = [
      "Approve the Janitorial Services Contract Amendment",
      "Interim Environmental Services Administrator",
      "Receive and File the Treasurer's Report for December 2020",
    ].map(bookmarkKey);
    const ends = new Map([
      [0, 0],
      [2, 2],
    ]);
    expect([...fillGaps(items, lone, new Set([1]), ends)]).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);

    expect([...fillGaps(items.slice(0, 2), lone.slice(0, 2), new Set([1]), new Map([[0, 0]]))]).toEqual([[0, 0]]);
  });
});

describe("fillGaps: one item of a gap sharing the bookmark's words", () => {
  const STUDY = itemKey("1.", "Sister City Program Consideration – Presentation by Rob Frizzelle, Community Services Director");
  const ANNIVERSARY = itemKey("2.", "70th Anniversary Committee – Presentation by Rob Frizzelle, Community Services Director");
  const BETWEEN = [
    itemKey("", "CITY COUNCIL/SUCCESSOR AGENCY/HOUSING AUTHORITY/ ROLL CALL"),
    itemKey("", "ANNOUNCEMENT OF SUPPLEMENTAL COMMUNICATIONS"),
    itemKey("", "CITY MANAGER / MAYOR UPDATE"),
    itemKey("", "PRESENTATIONS"),
  ];
  const MINUTES = itemKey("1.", "Receive and File the Draft Minutes of the May 5, 2026 Regular City Council Meeting");
  const memo = (title: string): readonly BookmarkKey[] =>
    ["Study Session Memo; Sister City Program Consideration", title, "Minutes - May 5, 2026"].map(bookmarkKey);

  it("pairs a bookmark sharing two words with study item 2 and none with the entries beside it", () => {
    const items = [STUDY, ANNIVERSARY, ...BETWEEN, MINUTES];
    expect([...fillGaps(items, memo("Study Session Memo; 70 Anniversary Committee"), new Set([1]), new Map([[0, 0], [6, 2]]))]).toEqual([
      [0, 0],
      [1, 1],
      [6, 2],
    ]);
  });

  it("pairs none when it shares one word, or two with each of two items, or stands at the packet's edge", () => {
    const items = [STUDY, ANNIVERSARY, ...BETWEEN, MINUTES];
    const ends = new Map([
      [0, 0],
      [6, 2],
    ]);
    expect([...fillGaps(items, memo("Study Session Memo; Anniversary Celebration Plans"), new Set([1]), ends)]).toEqual([
      [0, 0],
      [6, 2],
    ]);
    const twice = [STUDY, ANNIVERSARY, itemKey("3.", "Anniversary Committee Budget Request"), ...BETWEEN, MINUTES];
    expect(
      [...fillGaps(twice, memo("Study Session Memo; 70 Anniversary Committee"), new Set([1]), new Map([[0, 0], [7, 2]]))],
    ).toEqual([
      [0, 0],
      [7, 2],
    ]);
    const edge = [STUDY, ANNIVERSARY, ...BETWEEN];
    expect([...fillGaps(edge, memo("Study Session Memo; 70 Anniversary Committee").slice(0, 2), new Set([1]), new Map([[0, 0]]))]).toEqual([[0, 0]]);
  });
});
