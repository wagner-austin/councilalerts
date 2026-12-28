import { describe, expect, it } from "vitest";

import {
  identifiersOf,
  joinItems,
  normalise,
  splitBookmarkTitle,
  tellingWords,
} from "../../../src/parsers/agenda-pdf/packet-join.js";
import { normaliseNumber } from "@councilalerts/civic-sources";
import type { BookmarkKey, ItemKey } from "../../../src/parsers/agenda-pdf/packet-join.js";

function itemKey(number: string, title: string, unique = true): ItemKey {
  const numbers = new Set(number === "" ? [] : [normaliseNumber(number)]);
  const normalised = normalise(title);
  return {
    numbers,
    unique: unique ? numbers : new Set(),
    title: normalised,
    words: tellingWords(normalised),
    identifiers: identifiersOf(title),
    listsReport: false,
  };
}

function bookmarkKey(title: string): BookmarkKey {
  const split = splitBookmarkTitle(title);
  return { ...split, words: tellingWords(split.rest) };
}

const POSTING = bookmarkKey("Affidavit of Posting");

function join(items: readonly ItemKey[], bookmarks: readonly BookmarkKey[]): readonly (readonly [number, number])[] {
  return [...joinItems(items, bookmarks, new Set(bookmarks.map((_, index) => index)))];
}

describe("splitBookmarkTitle", () => {
  it("reads the number a bookmark opens with, past a file number, the rest and the whole", () => {
    expect(splitBookmarkTitle("4.4 – 3378 : Warrant Register")).toEqual({
      number: "4.4",
      glued: false,
      rest: "warrant register",
      heading: "warrant register",
      whole: "4 4 3378 warrant register",
      wholeHeading: "4 4 3378 warrant register",
      identifiers: new Set(),
    });
    expect(splitBookmarkTitle("09B-Intercare Amendment")).toMatchObject({
      number: "9b",
      glued: false,
      rest: "intercare amendment",
      whole: "09b intercare amendment",
    });
    expect(splitBookmarkTitle("A. Warrants")).toMatchObject({ number: "a", glued: false, rest: "warrants", whole: "a warrants" });

    expect(splitBookmarkTitle("6D - Authority to Advertise")).toMatchObject({ number: "6d", glued: false });
    expect(splitBookmarkTitle("10B-ORD 2020-04 ADUs")).toMatchObject({ number: "10b", glued: false });
    expect(splitBookmarkTitle("6-UNIT RESIDENTIAL APARTMENT PROJECT, AT 9312 CHAPMAN AVENUE")).toMatchObject({
      number: "6",
      glued: true,
      rest: "unit residential apartment project at 9312 chapman avenue",
    });
  });

  it("reads the heading as the title's first line after its number, as Fountain Valley's 2023-05-02 item 7", () => {
    expect(
      splitBookmarkTitle(
        "Hoy Civil Engineering As Needed Professional Engineering Services.\r\n1.\tApprove a Budget Transfer of $20,000\r\n2.\tApprove Amendment No. 1",
      ),
    ).toEqual({
      number: "",
      glued: false,
      rest: "hoy civil engineering as needed professional engineering services 1 approve a budget transfer of 20 000 2 approve amendment no 1",
      heading: "hoy civil engineering as needed professional engineering services",
      whole: "hoy civil engineering as needed professional engineering services 1 approve a budget transfer of 20 000 2 approve amendment no 1",
      wholeHeading: "hoy civil engineering as needed professional engineering services",
      identifiers: new Set(),
    });

    expect(splitBookmarkTitle("7.\nLease Amendments\nExhibit A")).toMatchObject({
      number: "7",
      heading: "lease amendments",
      wholeHeading: "7 lease amendments",
    });
  });

  it("reads the number after the word Item in any case, and nothing from a word alone", () => {
    expect(splitBookmarkTitle("Item 7.1 - City Council Minutes")).toMatchObject({
      number: "7.1",
      rest: "city council minutes",
    });
    expect(splitBookmarkTitle("ITEM 4.2 - Donate Life Month")).toMatchObject({ number: "4.2", rest: "donate life month" });

    expect(splitBookmarkTitle("Itme 7.0 - Consent Calendar Summary")).toMatchObject({
      number: "7.0",
      rest: "consent calendar summary",
    });
    expect(splitBookmarkTitle("Item Report")).toMatchObject({ number: "", rest: "item report", whole: "item report" });
    expect(splitBookmarkTitle("Itemized Register")).toMatchObject({
      number: "",
      rest: "itemized register",
      whole: "itemized register",
    });
  });
});

describe("splitBookmarkTitle: CivicClerk's printouts, Laguna Hills 2021-09-28", () => {
  it("reads a printout's lead as no part of the title", () => {
    const title = "approval of minutes for september 14 2021 regular meeting";
    expect(splitBookmarkTitle("Printout: 2580 : Approval of Minutes for September 14, 2021, Regular Meeting")).toEqual({
      number: "",
      glued: false,
      rest: title,
      heading: title,
      whole: title,
      wholeHeading: title,
      identifiers: new Set(),
    });
  });

  it("joins the printout to its item by the title the lead hid, where words alone may not join it", () => {

    const item = itemKey("", "AMERICAN RESCUE PLAN ACT");
    expect([...joinItems([item], [bookmarkKey("Printout: 2534 : American Rescue Plan Act")], new Set())]).toEqual([[0, 0]]);
  });
});

describe("tellingWords", () => {
  it("keeps words of four letters or more that are not common, and no number", () => {
    expect([...tellingWords(normalise("City Council Minutes of 12.16.2024 with the Treasurer"))]).toEqual([
      "minutes",
      "treasurer",
    ]);
  });
});

describe("joinItems", () => {
  it("joins Laguna Woods's Item-numbered bookmarks to their items, each to its own", () => {
    const joined = join(
      [itemKey("7.1", "City Council Minutes"), itemKey("7.2", "Payment Register")],
      ["Item 7.0 - Consent Calendar Summary", "Item 7.1 - City Council Minutes", "Item 7.2 - Payment Register"].map(
        bookmarkKey,
      ),
    );
    expect(joined).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it("joins the bookmark that opens the item's title over one that runs past it", () => {
    const item = itemKey("", "Approve Agreement for Street Sweeping Services");
    const pastIt = bookmarkKey("Approve Agreement for Street Sweeping Services 2024");
    const opensIt = bookmarkKey("Approve Agreement for Street Sweeping");
    expect(join([item], [pastIt, opensIt])).toEqual([[0, 1]]);
  });

  it("joins by shared words alone only what the stronger joins leave, as Fountain Valley's 2025-10-23 item 5", () => {
    const items = [
      itemKey("4.", "Approval of the Memorandum of Understanding for a Business Improvement District"),
      itemKey(
        "5.",
        "A Public Hearing to Introduce and Set for First Reading-Adoption an Ordinance Repealing and Reenacting Portions of Title 18",
      ),
      itemKey("6.", "First Read and Introduction of an Ordinance amending Chapter 14.17"),
    ];
    const bookmarks = [
      "Approval of the Memorandum of Understanding for a Business Improvement District",
      "A Public Hearing to adopt an ordinance repealing and reenacting portions of Title 18",
      "First Read and Introduction of an Ordinance amending Chapter 14.17",
    ].map(bookmarkKey);
    expect(join(items, bookmarks)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);

    expect([...joinItems(items, bookmarks, new Set([0, 2]))]).toEqual([
      [0, 0],
      [2, 2],
    ]);

    const thin = bookmarkKey("Public Hearing Ordinance Notice Mailing Affidavit Proof Publication");
    expect(join([items[1] ?? itemKey("", "")], [thin, POSTING])).toEqual([]);
  });

  it("joins by words a bookmark that opens alike with its item and then runs on, as Fountain Valley's 2025-09-25 item 10", () => {
    const bear = itemKey(
      "10.",
      "Approve Amendment No. 2 to CON 21-63 (1040) with Bear Electrical Solutions, LLC – Presentation by Ryan Damon, Engineering Associate",
    );
    const bookmark = bookmarkKey(
      "Approve Amendment No. 2 to CON 21-63 (1040) with Bear Electrical Solutions, LLC for Street Light Maintenance and Repair Services to extend the contract for an additional two (2) year term, beginning October 19, 2025; and increase the total contract sum by",
    );
    expect(join([bear], [bookmark])).toEqual([[0, 0]]);

    const cut = itemKey("6.", "Second Read and Adoption of An Ordinance Adding Chapters 4.35 Group Homes and");
    const whole = bookmarkKey(
      "Second Read and Adoption of An Ordinance Adding Chapters 4.35 Group Homes and 21.29 Group Homes and Amending Section 21.08.030 Residential Zoning District Land Uses and Permit Requirements to the Fountain Valley Municipal Code",
    );
    expect(join([cut], [whole])).toEqual([[0, 0]]);

    const apart = bookmarkKey("Approve Amendment to the Landscape Maintenance Contract with Mariposa for Parks and Medians");
    expect(
      join([itemKey("10.", "Approve Amendment No. 2 to CON 21-63 with Bear Electrical for Street Light Maintenance Repair")], [
        apart,
        POSTING,
      ]),
    ).toEqual([]);
  });

  it("joins in order a gap's items and as many free bookmarks, as Fountain Valley's 2023-04-18 items 7 and 8", () => {
    const items = [
      itemKey("6.", "Adopt a Resolution of Intention and Approve a First Reading of an Ordinance"),
      itemKey("7.", "Approve the purchase of Nutanix HCI, and authorize the City Manager to execute an agreement"),
      itemKey("8.", "Authorize the Finance Director to create a Measure HH Reserve and assign reserves"),
      itemKey("9.", "Adopt the City Council Resolution that approves the Purchase and Sale Agreement for 17101 Bushard Street"),
    ];
    const marks = [
      "Adopt a Resolution of Intention and Approve a First Reading of an Ordinance",
      "Purchase and Implementation of Nutanix HCI.",
      "Assignment of Measure HH Reserves",
      "Purchase and Sale Agreement for 17101 Bushard Street, Fountain Valley, CA 92708",
    ].map(bookmarkKey);
    expect(join(items, marks)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ]);

    expect([...joinItems(items, marks, new Set([3]))]).toEqual([
      [0, 0],
      [3, 3],
    ]);

    const unnamed = [...marks.slice(0, 2), bookmarkKey("Unrelated Grant Report"), ...marks.slice(3)];
    expect(join(items, unnamed)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
    const numbered = [...marks.slice(0, 2), bookmarkKey("12.0 - Unrelated Grant Report"), ...marks.slice(3)];
    expect(join(items, numbered)).toEqual([
      [0, 0],
      [1, 1],
      [3, 3],
    ]);
  });

  it("fills a gap at the packet's edge only with a bookmark sharing three telling words", () => {
    const first = itemKey("1.", "Resolution Approving Fees for Planning Services");
    const last = itemKey("2.", "Approve a Contract for Capital Improvements with Horizons Construction Company");
    expect(join([first], [bookmarkKey("Resolution")])).toEqual([]);

    const consent = [
      itemKey("3.a.", "Adoption of a Proclamation recognizing June 19th as Juneteenth in Garden Grove. (Action Item)"),
      itemKey("3.b.", "Adoption of a Proclamation declaring June 20th as World Refugee Day in Garden Grove. (Action Item)"),
    ];
    const opening = ["Proclamation Juneteenth", "Proclamation World Refugee Day June 2022"].map(bookmarkKey);
    expect(join(consent, opening)).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(join(consent, [POSTING, opening[1]].filter((mark) => mark !== undefined))).toEqual([[1, 1]]);
    expect(
      join([last], [bookmarkKey("Information Technology Upgrades\n1. Approve the Construction Contract with Horizons Construction Company")]),
    ).toEqual([[0, 0]]);
  });

  it("joins by its title a bookmark numbered as another item, as La Palma's 2024-09-03 renumbered regular items", () => {
    const items = [
      itemKey("8.", "Crossing Guard Services Agreement with All City Management Services"),
      itemKey("9.", "Introduction to OpenGov Online Services Portal"),
      itemKey("10.", "Water Staffing Augmentation Update"),
    ];
    const marks = ["8. Introduction to OpenGov Online Services Portal", "9. Water Staffing Augmentation Update"].map(bookmarkKey);
    expect(join(items, marks)).toEqual([
      [1, 0],
      [2, 1],
    ]);

    const renumbered = [itemKey("8.", "Crossing Guard Agreement"), itemKey("9.", "Online Services Portal Introduction")];
    expect(join(renumbered, [bookmarkKey("8. Portal Services Online"), POSTING])).toEqual([[0, 0]]);
  });

  it("joins an item to the bookmark carrying its number and opening its title, over an exhibit opening it further", () => {

    const items = [
      itemKey("6.", "Southern California Edison Company Right-of-Way Use for Park Purposes"),
      itemKey("7.", "Valley View Street Pavement Rehabilitation Project — Cooperative Agreement with the Cities of Buena Park and Cerritos"),
      itemKey("8.", "Response to the 2025-26 Orange County Grand Report: PFAS and Public Awareness"),
    ];
    const marks = [
      "7. Valley View Street Pavement Rehabilitation Project",
      "Item Report",
      "Valley View  Street Pavement Rehabilitation Project Cooperative Agreement",
    ].map(bookmarkKey);
    expect(join(items, marks)).toEqual([[1, 0]]);

    const unnumbered = [bookmarkKey("Valley View Street Pavement Rehabilitation Project"), ...marks.slice(1)];
    expect(join(items, unnumbered)).toEqual([[1, 2]]);
  });

  it("joins no item to a bookmark that says nothing but a number or a range, a packet's part", () => {
    const parts = ["1", "2"].map(bookmarkKey);
    expect(parts.map((part) => part.number)).toEqual(["1", "2"]);

    const repeated = [
      itemKey("1.", "Conference with Labor Negotiators", false),
      itemKey("2.", "Conference with Legal Counsel", false),
      itemKey("1.", "Receive and File the Minutes", false),
      itemKey("2.", "Approve the Warrants", false),
    ];
    expect(join(repeated, parts)).toEqual([]);

    const april = [
      itemKey("1.", "Receive and File the Draft Minutes of the March 15, 2022 Regular City Council Meeting"),
      itemKey("2.", "Approve a Second Amendment to the Agreement CON-19"),
      itemKey("3.", "Receive and File Fountain Valley Six Month Strategic Objectives Update"),
    ];
    expect(join(april, ["1", "2", "3"].map(bookmarkKey))).toEqual([]);

    const ranges = ["1-9", "10-13"].map(bookmarkKey);
    expect(ranges.map((range) => [range.number, range.rest])).toEqual([
      ["1", "9"],
      ["10", "13"],
    ]);
    expect(join([itemKey("1.", "Draft Minutes of the June 2, 2020 Regular City Council Meeting"), ...april.slice(1)], ranges)).toEqual([]);

    expect(join(april, [bookmarkKey("1. Draft Minutes March 15")])).toEqual([[0, 0]]);
  });

  it("joins a bookmark whose article reads as a letter by its whole title, as Fountain Valley's 2026-06-02 item 6", () => {
    const gann = itemKey("6.", "A Resolution Adopting the FY 2026/27 GANN Appropriations Limit");
    const bookmark = bookmarkKey("A Resolution Adopting the FY 2026/27 GANN Appropriations Limit");
    expect(bookmark.number).toBe("a");
    expect(join([gann], [bookmark])).toEqual([[0, 0]]);

    expect(join([itemKey("A.", "Presentations to Mayor Jordan Nefulda")], [bookmarkKey("B. Declaring Election Results")])).toEqual(
      [],
    );
  });

  it("joins a bookmark naming its item by an application number beside a number every section repeats, as Laguna Hills's 2025-06-10 hearing", () => {

    const items = [
      itemKey("1", "Capital Improvement Program General Plan Conformity", false),
      itemKey(
        "1",
        "Conditional Use Permit (CUP) No. USE-0188-2024, a request by Property Owner Alex Rivera for Approval of a Proposed Roof Deck",
        false,
      ),
    ];
    expect(join(items, [bookmarkKey("1 CUP No. USE-0188-2024")])).toEqual([[1, 0]]);

    expect(join(items, [bookmarkKey("1 CUP No. USE-0199-2024")])).toEqual([]);
  });

  it("keeps a number of digits as one among items that go by none, as Mission Viejo's 2021-05-25 minutes", () => {

    const items = [itemKey("", "Conference with Legal Counsel: Existing Litigation"), itemKey("", "City Council Minutes")];
    expect(join(items, [bookmarkKey("1. - City Council Minutes")])).toEqual([[1, 0]]);

    expect(join([itemKey("", "A Resolution Adopting the FY 2026/27 GANN Appropriations Limit")], [bookmarkKey("A Resolution Adopting the FY 2026/27 GANN Appropriations Limit")])).toEqual([[0, 0]]);
  });

  it("joins a bookmark numbered as an item and a letter no item goes by to that item, as Stanton's 2022-06-28 8A", () => {

    const items = [
      itemKey("7.", "PLEDGE OF ALLEGIANCE"),
      itemKey("8.", "SPECIAL PRESENTATIONS AND AWARDS"),
      itemKey("9A.", "MOTION TO APPROVE THE READING BY TITLE OF ALL ORDINANCES AND RESOLUTIONS"),
    ];
    expect(join(items, [bookmarkKey("8A - Parks Make Life Better Month! Proclamation")])).toEqual([[1, 0]]);

    expect(join([itemKey("8.", "SPECIAL PRESENTATIONS"), itemKey("8A.", "PARKS MONTH")], [bookmarkKey("8A - Parks Month")])).toEqual([
      [1, 0],
    ]);

    const adjourned = [itemKey("8A.", "CONSIDERATION OF RESOLUTION NO. 2024-19"), itemKey("9.", "ADJOURNMENT")];
    expect(join(adjourned, [bookmarkKey("9A - Consideration of ENA Agmt. (Oak/Pacific Development)")])).toEqual([]);
  });

  it("joins a bookmark whose heading opens the item's title, the recommendation after it on later lines", () => {
    const items = [
      itemKey("6.", "Adopt a Resolution to Establish a Retiree Health Savings Plan Agreement"),
      itemKey("7.", "Hoy Civil Engineering As Needed Professional Engineering Services."),
    ];
    const bookmarks = [
      "Adopt a Resolution to Establish a Retiree Health Savings Plan Agreement",
      "Hoy Civil Engineering As Needed Professional Engineering Services.\r\n1.\tApprove a Budget Transfer of $20,000 from the FY22/23 General Fund Engineering Budget to the General Fund Traffic Budget.\r\n2.\tApprove Amendment No. 1 to the Hoy Civil Engineering CON-126",
    ].map(bookmarkKey);

    expect([...joinItems(items, bookmarks, new Set())]).toEqual([
      [0, 0],
      [1, 1],
    ]);

    expect(join([itemKey("6.", "A Resolution Adopting the Appropriations Limit")], [
      bookmarkKey("A Resolution Adopting the Appropriations Limit\nExhibit A: Calculation"),
    ])).toEqual([[0, 0]]);
  });

  describe("Garden Grove's 2021-03-09 packet", () => {

    const items = [
      itemKey("2.a.", "Adoption of a Proclamation memorializing those impacted by and lost to the COVID-19 virus. (Action Item)"),
      itemKey("2.b.", "Adoption of a Proclamation proclaiming the month of March as Women's History Month. (Action Item)"),
      itemKey("2.c.", "Receive and file the 2020 Annual Progress Report on the status of the General Plan. (Action Item)"),
      itemKey(
        "2.d.",
        "Approval of the Fourth Amendment to the Steelcraft Lease Agreement for the property located at 12900 Euclid Street, Garden Grove. (Action Item)",
      ),
      itemKey("2.e.", "Authorize the issuance of a purchase order to Garden Grove Kia for two new sedans. (Cost: $53,175.50) (Action Item)"),
      itemKey("2.f.", "Receive and file minutes from the meeting held on February 23, 2021. (Action Item)"),
      itemKey("2.g.", "Receive and file warrants. (Action Item)"),
      itemKey("2.h.", "Approval to waive full reading of ordinances listed. (Action Item)"),
      itemKey(
        "3.a.",
        "Adoption of Resolutions for a Mitigated Negative Declaration, a Mitigation Monitoring and Reporting Program, and General Plan Amendment No. GPA-001-2021, for a 6-unit apartment project located at 9312 Chapman Avenue; and introduce and conduct the first reading of an Ordinance to approve Amendment No. A-030-2021",
      ),
      itemKey("4.a.", "Second reading by title only and adoption of Ordinance No. 2919 Entitled:"),
      itemKey("5.a.", "Discussion on conducting a Charter City feasibility study as requested by Council Member Brietigam. (Action Item)"),
      itemKey("6.", "ADJOURNMENT"),
    ];
    const marks = [
      "Meeting Agenda",
      "Proclamation memorializing those impacted by and lost to the COVID-19 virus",
      "Proclamation - Womens History Month",
      "Receive and file the 2020 Annual Progress Report on the status of the General Plan",
      "APPROVAL OF FOURTH AMENDMENT TO THE STEELCRAFT LEASE",
      "Authorize the Issuance of a Purchase Order to Garden Grove Kia for the Purchase of Two (2)  New Sedans",
      "Minutes",
      "Warrants",
      "6-UNIT RESIDENTIAL APARTMENT PROJECT, AT 9312 CHAPMAN AVENUE: CONSIDERATION OF RESOLUTIONS ADOPTING A MITIGATED NEGATIVE DECLARATION AND MITIGATION MONITORING AND REPORTING PROGRAM FOR THE PROJECT AND APPROVING GPA 001 2021; AND CONSIDERATION FOR INTRODUCTION AND FIRST READING OF AN ORDINANCE APPROVING AMENDMENT NO. A 030 2021 (PUBLIC HEARING)",
      "Second reading of Ordinance No. 2919",
    ].map(bookmarkKey);

    it("joins the public hearing's report to its item, not to the ADJOURNMENT its glued 6 reads as", () => {
      const joined = new Map(join(items, marks));
      expect(joined.get(8)).toBe(8);
      expect(joined.get(9)).toBe(9);
      expect(joined.has(11)).toBe(false);
    });

    it("pairs a gap's three free bookmarks with three of its four items, passing over 2.h, which has none", () => {
      expect(join(items, marks)).toEqual([
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 4],
        [4, 5],
        [5, 6],
        [6, 7],
        [8, 8],
        [9, 9],
      ]);
    });

    it("leaves unpaired a bookmark with no item left after the others, and pairs the rest, both orders kept", () => {

      const swapped = [...marks.slice(0, 6), bookmarkKey("Warrants"), bookmarkKey("Minutes"), ...marks.slice(8)];
      const joined = new Map(join(items, swapped));
      expect([joined.has(5), joined.get(6), joined.get(8)]).toEqual([false, 6, 8]);

      const memo = [...marks.slice(0, 6), bookmarkKey("Minutes and Ordinances Memo"), ...marks.slice(8)];
      expect(new Map(join(items, memo)).has(5)).toBe(false);

      const anchored = [...marks.slice(0, 6), bookmarkKey("Minutes and Ordinances Memo"), ...marks.slice(7)];
      expect(new Map(join(items, anchored)).get(5)).toBe(6);

      expect(join([items[0], items[5], items[9]].filter((item) => item !== undefined), [marks[1], marks[6], marks[7], marks[9]].filter((mark) => mark !== undefined))).toEqual([
        [0, 0],
        [2, 3],
      ]);
    });
  });

  it("pairs a gap's bookmark with the item that prints the same identifier, as Garden Grove's 2023-12-12 4.l", () => {

    const items = [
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
    const marks = [
      "Receive and File the Fiscal Year 2022-23 Development Impact Fee Annual Report",
      "Minutes",
      "Warrants",
      "Notice of Completion - Proj CP1316000",
      "Approve an Amendment to Cooperative Agreement and Award construction contract",
    ].map(bookmarkKey);
    expect(join(items, marks)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [4, 3],
      [5, 4],
    ]);

    const yearOnly = [...marks.slice(0, 3), bookmarkKey("Notice of Completion - 2023"), ...marks.slice(4)];
    expect(new Map(join(items, yearOnly)).has(4)).toBe(false);
  });

  it("joins a letter every section repeats only through a shared word", () => {
    const repeated = itemKey("A.", "Warrants", false);
    expect(join([repeated], [bookmarkKey("A. Declaring Election Results")])).toEqual([]);
    expect(join([repeated], [bookmarkKey("A. Warrants Register")])).toEqual([[0, 0]]);
  });
});
