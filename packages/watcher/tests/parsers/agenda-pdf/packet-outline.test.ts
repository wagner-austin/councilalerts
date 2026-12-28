import { describe, expect, it } from "vitest";

import { packetOutlineItemDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import { item, mark, rows } from "./_outline.js";

describe("packetOutlineItemDocuments: where an item's report is", () => {
  it("reads a report child and the exhibits after it, each to the page before the next", () => {
    const { documents } = packetOutlineItemDocuments(
      [
        mark("B. Ordinance No. 2025-13", 11, [mark("Agenda Report", 11), mark("Ordinance No. 2025-13", 17)]),
        mark("C. Treasurer Investment Report", 20, [mark("Agenda Report", 20)]),
      ],
      24,
      4,
      [item("B.", "Ordinance No. 2025-13"), item("C.", "Treasurer Investment Report")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["Agenda Report", 11, 16]],
      exhibits: [["Ordinance No. 2025-13", 17, 19]],
    });

    expect(rows(documents, 1)).toEqual({ reports: [["Agenda Report", 20, 24]], exhibits: [] });
  });

  it("reads the item's own pages as its report when they come before its first child", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("4.4 – 3378 : Warrant Register", 22, [mark("4.4.a – Warrant Register", 23)]), mark("4.5 – 3380 : Minutes", 30)],
      31,
      8,
      [item("4.4", "Warrant Register"), item("4.5", "Minutes")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["4.4 – 3378 : Warrant Register", 22, 22]],
      exhibits: [["4.4.a – Warrant Register", 23, 29]],
    });

    expect(rows(documents, 1)).toEqual({ reports: [["4.5 – 3380 : Minutes", 30, 31]], exhibits: [] });
  });

  it("keeps the item's own pages as an exhibit when a later child is titled as the report", () => {

    const { documents } = packetOutlineItemDocuments(
      [
        mark("7.2.2 – 2585 : Agreement for Street Sweeping Services", 65, [
          mark("Attachment A - September 14, 2021 City Council Meeting Staff Report and Attachments", 70),
          mark("Attachment B - Agreement", 77),
        ]),
      ],
      78,
      8,
      [item("7.2.2", "Agreement for Street Sweeping Services")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["Attachment A - September 14, 2021 City Council Meeting Staff Report and Attachments", 70, 76]],
      exhibits: [
        ["7.2.2 – 2585 : Agreement for Street Sweeping Services", 65, 69],
        ["Attachment B - Agreement", 77, 78],
      ],
    });
  });

  it("reads no report for an item whose first child opens on its own page", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("2. Approval of Minutes", 7, [mark("Draft Minutes November 18", 7)]), mark("3. Warrants", 12)],
      14,
      6,
      [item("2.", "Approval of Minutes"), item("3.", "Warrants")],
      [],
    );
    expect(rows(documents, 0)).toEqual({ reports: [], exhibits: [["Draft Minutes November 18", 7, 11]] });
  });

  it("reads a child by the name the platform gives the report", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("5. Budget Amendment", 9, [mark("Exhibit A Budget", 9), mark("Fiscal Memo", 12)])],
      15,
      2,
      [item("5.", "Budget Amendment", ["Fiscal Memo"])],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["Fiscal Memo", 12, 15]],
      exhibits: [["Exhibit A Budget", 9, 11]],
    });
  });

  it("reads a child titled like the item as the report when no child is titled as one", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("7. Second Reading of Ordinance 789", 30, [mark("Second Reading of Ordinance 789", 30), mark("Ordinance", 32)])],
      35,
      6,
      [item("7.", "Second Reading of Ordinance 789")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["Second Reading of Ordinance 789", 30, 31]],
      exhibits: [["Ordinance", 32, 35]],
    });
  });

  it("files a child titled like the item as an exhibit when a child is titled as the report", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("E. Notice of Completion", 217, [mark("Agenda Report", 217), mark("Notice of Completion", 219)])],
      219,
      6,
      [item("E.", "Notice of Completion")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["Agenda Report", 217, 218]],
      exhibits: [["Notice of Completion", 219, 219]],
    });
  });

  it("leaves a child that is itself an item's bookmark to that item", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("12. Status Report", 40, [mark("Staff Report", 40), mark("13. First Reading", 43, [mark("Staff Report", 43)])])],
      45,
      6,
      [item("12.", "Status Report"), item("13.", "First Reading")],
      [],
    );
    expect(rows(documents, 0)).toEqual({ reports: [["Staff Report", 40, 42]], exhibits: [] });
    expect(rows(documents, 1)).toEqual({ reports: [["Staff Report", 43, 45]], exhibits: [] });
  });

  it("lets no bookmark inside an exhibit end the item's documents", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("3. Housing Element", 10, [mark("Staff Report", 10), mark("Draft Element", 12, [mark("Chapter 2", 20)])])],
      30,
      4,
      [item("3.", "Housing Element")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["Staff Report", 10, 11]],
      exhibits: [["Draft Element", 12, 30]],
    });
  });

  it("passes over a bookmark that opens no page", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("Web link", null), mark("1. Warrants", 5, [mark("Staff Report", 5)])],
      6,
      4,
      [item("1.", "Warrants")],
      [],
    );
    expect(rows(documents, 0)).toEqual({ reports: [["Staff Report", 5, 6]], exhibits: [] });
  });

  it("refuses a bookmark past the packet's end", () => {
    expect(() =>
      packetOutlineItemDocuments([mark("1. Warrants", 9, [mark("Staff Report", 9)])], 6, 4, [item("1.", "Warrants")], []),
    ).toThrow('packet document "Staff Report"');
  });
});

describe("packetOutlineItemDocuments: which bookmark is an item's", () => {
  it("passes over an item bookmarked only on the agenda's own pages", () => {
    const { documents } = packetOutlineItemDocuments(
      [
        mark("A. Presentation to Mayor Jordan Nefulda", 1),
        mark("A. Declaring and Certifying the Results of the November 5, 2024 General Municipal Election", 7, [
          mark("Agenda Report", 7),
        ]),
      ],
      9,
      6,
      [
        item("A.", "Presentation to Mayor Jordan Nefulda"),
        item("A.", "Declaring and Certifying the Results of the November 5, 2024 General Municipal Election"),
      ],
      [],
    );
    expect(rows(documents, 0)).toBeNull();
    expect(rows(documents, 1)?.reports).toEqual([["Agenda Report", 7, 9]]);
  });

  it("keeps a later item's bookmark from an item that shares its letter and a word", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("A. Declaring the Election Results", 7, [mark("Agenda Report", 7)])],
      9,
      6,
      [item("A.", "Presentation on the Election"), item("A.", "Declaring the Election Results")],
      [],
    );
    expect(rows(documents, 0)).toBeNull();
    expect(rows(documents, 1)?.reports).toEqual([["Agenda Report", 7, 9]]);
  });

  it("joins no bookmark whose number differs or that shares no telling word", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("4. Warrants", 7), mark("5. City Council Minutes", 9)],
      10,
      6,
      [item("5.", "Warrants"), item("5.", "City Council Report")],
      [],
    );
    expect(documents.size).toBe(0);
  });

  it("joins an unnumbered bookmark that opens the item's title and says enough", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("Resolution", 7), mark("Continuing Local Emer", 8), mark("Warrants 12.16.2024", 10)],
      11,
      6,
      [item("", "Resolution Approving Fees"), item("", "Continuing Local Emergency Declaration"), item("", "Warrants")],
      [],
    );

    expect([...documents.keys()]).toEqual([1]);
    expect(rows(documents, 1)?.reports).toEqual([["Continuing Local Emer", 8, 9]]);
  });

  it("joins an unnumbered bookmark whose title differs from the item's only in a number both print", () => {

    const minutes = "Receive and File the Draft Minutes of the October 18, 2022 Regular City Council Meeting";
    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("Receive and File the Draft Minutes of the October 4, 2022 Regular City Council Meeting", 5),
        mark("Receive and File the Draft Minutes of the September 4, 2022 Meeting", 12),
        mark("Approval of the Warrant Register 10.4.2022", 14),
      ],
      15,
      4,
      [item("", minutes), item("", "Approval of the Warrant Register")],
      [],
    );
    expect(rows(documents, 0)?.reports).toEqual([
      ["Receive and File the Draft Minutes of the October 4, 2022 Regular City Council Meeting", 5, 11],
    ]);

    expect(rows(documents, 1)?.reports).toEqual([["Approval of the Warrant Register 10.4.2022", 14, 15]]);
    expect(unplaced).toEqual(["Receive and File the Draft Minutes of the September 4, 2022 Meeting"]);
  });

  it("joins by words only a bookmark that opens a document, not one inside it, as Stanton's 2024-05-21 packet", () => {
    const outline = [
      mark("(1) SR - Tina Pacific ENA Termination-c1 (002) 05-21-2024", 5),
      mark("(3) Attachment B - Tina Pacific ENA Termination 05-21-2024", 15, [
        mark("9A - Consideration of ENA Agmt. (Tina/Pacific Development)", 15, [mark("Attachment: A", 20)]),
      ]),
      mark("(4) Attachment C - Tina Pacific ENA Termination 05-21-2024", 57),
    ];
    const termination = item(
      "8A.",
      "CONSIDERATION OF RESOLUTION NO. 2024-19 TERMINATING THE EXCLUSIVE NEGOTIATION AGREEMENT WITH TINA/PACIFIC DEVELOPMENT",
    );
    const { documents, unplaced } = packetOutlineItemDocuments(outline, 60, 4, [termination], []);
    expect([...documents.keys()]).toEqual([]);
    expect(unplaced).toHaveLength(3);
  });

  it("starts a run only at siblings bookmarked with the joined bookmark's own number, as Los Alamitos's 2022-10-17", () => {

    const { documents } = packetOutlineItemDocuments(
      [
        mark("10. CONSENT CALENDAR", 1, [
          mark("B. Findings Required by AB 361 for the Continued Use ", 43, [mark("Agenda Report", 43)]),
          mark("C. Notice of Completion for Arterial Overhead Street ", 46, [mark("Agenda Report", 46)]),
          mark("D. Community Development Block Grant (CDBG) Fiscal Ye", 49, [mark("Agenda Report", 49)]),
        ]),
      ],
      51,
      6,
      [
        item("B.", "Notice of Completion for Arterial Overhead Street Name Sign Replacement Project"),
        item("C.", "Community Development Block Grant (CDBG) Fiscal Year 2023/2024 Application"),
        item("B.", "Appoint a Council Member to Serve as the Alternate"),
      ],
      [],
    );
    expect([rows(documents, 0)?.reports, rows(documents, 1)?.reports]).toEqual([
      [["Agenda Report", 46, 48]],
      [["Agenda Report", 49, 51]],
    ]);
  });

  it("lists no page that is no document: the posting affidavit after the adjournment, a blank page", () => {

    const { unplaced } = packetOutlineItemDocuments(
      [
        mark("REGULAR MEETING OF", 1, [mark("ADJOURNMENT", 5)]),
        mark("AFFIDAVIT OF POSTING", 6),
        mark("6.0 - 1b - Intentionally Blank", 7),
        mark("Written Comments Received", 8),
      ],
      8,
      5,
      [item("1.", "Warrants of June 2, 2026")],
      [],
    );
    expect(unplaced).toEqual(["Written Comments Received"]);
  });

  it("lists no bookmark on the posting affidavit's page: the council roster printed above it", () => {

    const { unplaced } = packetOutlineItemDocuments(
      [
        mark("REGULAR MEETING OF", 1, [mark("ADJOURNMENT", 4)]),
        mark("Council Member Fred Minagar", 5),
        mark("AFFIDAVIT OF POSTING", 5),
        mark("Late Memo", 6),
      ],
      6,
      4,
      [item("1.", "Warrants of February 15, 2022")],
      [],
    );
    expect(unplaced).toEqual(["Late Memo"]);
  });

  it("reads a numbered bookmark for an unnumbered item by its title", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("6. Continuing Local Emergency", 8)],
      9,
      6,
      [item("", "Continuing Local Emergency Declaration")],
      [],
    );
    expect(rows(documents, 0)).toEqual({ reports: [["6. Continuing Local Emergency", 8, 9]], exhibits: [] });
  });

  it("reads the numbers a bookmark opens with", () => {
    const { documents } = packetOutlineItemDocuments(
      [
        mark("11. City Council Policy No. 101", 7),
        mark("4.6.a: Agreement Amendment", 8),
        mark("B-Intercare Holdings Agreement", 9),
        mark("Approve Agreement for Street Sweeping", 10),
      ],
      11,
      6,
      [
        item("11.", "City Council Policy No. 101 Update"),
        item("4.6.a", "Agreement Amendment"),
        item("B.", "Intercare Holdings Agreement"),
        item("12.", "Approve Agreement for Street Sweeping Services"),
      ],
      [],
    );
    expect([...documents.keys()]).toEqual([0, 1, 2, 3]);
  });

  it("reads a number after the word Item, as Laguna Woods's 2024 and 2025 packets bookmark every item", () => {

    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("Agenda", 1),
        mark("Item 7.1 - City Council Minutes", 43),
        mark("ITEM 7.2 - Payment Register", 53),
        mark("Item Report", 59),
      ],
      60,
      18,
      [item("7.1", "City Council Minutes"), item("7.2", "Payment Register")],
      [],
    );
    expect([rows(documents, 0), rows(documents, 1)]).toEqual([
      { reports: [["Item 7.1 - City Council Minutes", 43, 52]], exhibits: [] },
      { reports: [["ITEM 7.2 - Payment Register", 53, 58]], exhibits: [] },
    ]);

    expect(unplaced).toEqual(["Item Report"]);
  });

  it("reads the bookmarks beside an item that open with its number as its documents, as Laguna Woods's 2024 packets lay them out", () => {

    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("Agenda", 1),
        mark("6.1 - 1 - Staff Report", 20),
        mark("6.1 - 2 - City Treasurer's Report July 2024", 22, [mark("Investment Detail", 25)]),
        mark("7.0 - Consent Calendar Summary", 30),
        mark("8.1 - 1 - Staff Report", 31),
        mark("8.1 - 3a - Title Page - Exhibit A to Attachment A", 40),
        mark("8.1 - 3b - Intentionally Blank", 41),
      ],
      44,
      19,
      [item("6.1", "City Treasurer's Report"), item("8.1", "General Plan Amendment")],
      [],
    );
    expect([rows(documents, 0), rows(documents, 1)]).toEqual([
      {
        reports: [["6.1 - 1 - Staff Report", 20, 21]],
        exhibits: [["6.1 - 2 - City Treasurer's Report July 2024", 22, 29]],
      },
      {
        reports: [["8.1 - 1 - Staff Report", 31, 39]],
        exhibits: [
          ["8.1 - 3a - Title Page - Exhibit A to Attachment A", 40, 40],
          ["8.1 - 3b - Intentionally Blank", 41, 44],
        ],
      },
    ]);
    expect(unplaced).toEqual(["7.0 - Consent Calendar Summary"]);
  });

  it("keeps a run's first document's own headings inside it, as Laguna Woods's 2023-05-17 packet bookmarks them", () => {

    const { documents } = packetOutlineItemDocuments(
      [
        mark("Agenda", 1),
        mark("8.1 - 1 - AR City Manager Employment Agreement", 20, [mark("City of Laguna Woods", 20), mark("Agenda Report", 20)]),
        mark("8.1 - 2 - CLEAN City Manager Employment Agreement", 26, [mark("1. DUTIES AND TERM", 26)]),
        mark("9.1 - Coastal Greenbelt Authority", 40),
      ],
      44,
      19,
      [item("8.1", "City Manager Employment Agreement"), item("9.1", "Coastal Greenbelt Authority")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["8.1 - 1 - AR City Manager Employment Agreement", 20, 25]],
      exhibits: [["8.1 - 2 - CLEAN City Manager Employment Agreement", 26, 39]],
    });
  });

  it("reads a run's first document's children as documents when one goes by the item's number", () => {
    const { documents } = packetOutlineItemDocuments(
      [
        mark("Agenda", 1),
        mark("6.1 - 1 - Staff Report", 20, [mark("6.1 - 1a - Exhibit A", 21)]),
        mark("6.1 - 2 - Resolution", 23),
        mark("7.1 - Warrant Register", 30),
      ],
      34,
      19,
      [item("6.1", "Investment Policy"), item("7.1", "Warrant Register")],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["6.1 - 1 - Staff Report", 20, 20]],
      exhibits: [
        ["6.1 - 1a - Exhibit A", 21, 22],
        ["6.1 - 2 - Resolution", 23, 29],
      ],
    });
  });

  it("reads the lettered run beside an unnumbered item's bookmark as its documents, in count from a", () => {

    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("Printout: 2534 : American Rescue Plan Act", 4),
        mark("a. ATTACHMENT A-1 Spending Plan", 19),
        mark("b. ATTACHMENT A-2 Expenditure Report", 58),
        mark("d. Resolution", 66),
      ],
      70,
      3,
      [{ numbers: [], title: "AMERICAN RESCUE PLAN ACT", reportNames: [], text: "" }],
      [],
    );
    expect(rows(documents, 0)).toEqual({
      reports: [["Printout: 2534 : American Rescue Plan Act", 4, 18]],
      exhibits: [
        ["a. ATTACHMENT A-1 Spending Plan", 19, 57],
        ["b. ATTACHMENT A-2 Expenditure Report", 58, 65],
      ],
    });

    expect(unplaced).toEqual(["d. Resolution"]);
  });

  it("joins no item by the letter of an attachment nested under another bookmark, as Laguna Hills's 2020-01-28 packet nests its minutes", () => {

    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("Agenda Packet", 1, [
          mark("3. CONSENT CALENDAR", 2, [
            mark("2. 2046 : Approval of Minutes for January 14, 2020, Regular Meeting", 2, [
              mark("Printout: 2046 : Approval of Minutes for January 14, 2020, Regular Meeting", 10),
              mark("a. 200114 CC Minutes", 11),
            ]),
          ]),
        ]),
        mark("Appendix", 10, [
          mark("3.2 · 2046 : Approval of Minutes for January 14, 2020, Regular Meeting", 10, [
            mark("3.2.a · 200114 CC Minutes", 11),
          ]),
        ]),
      ],
      20,
      9,
      [
        item("A.", "CONFERENCE WITH LEGAL COUNSEL-ANTICIPATED LITIGATION"),
        item("3.2", "Approval of Minutes for January 14, 2020, Regular Meeting"),
      ],
      [],
    );
    expect([rows(documents, 0), rows(documents, 1)]).toEqual([
      null,
      {
        reports: [["3.2 · 2046 : Approval of Minutes for January 14, 2020, Regular Meeting", 10, 10]],
        exhibits: [["3.2.a · 200114 CC Minutes", 11, 20]],
      },
    ]);
    expect(unplaced).toEqual([]);

    const top = packetOutlineItemDocuments([mark("a. Approval of Minutes", 4)], 6, 3, [item("a.", "Approval of Minutes")], []);
    expect(rows(top.documents, 0)?.reports).toEqual([["a. Approval of Minutes", 4, 6]]);
  });

  it("reads no title's first word as a lettered attachment, as Fountain Valley's 2023-06-06 packet bookmarks item 7", () => {
    const { documents } = packetOutlineItemDocuments(
      [
        mark("Resolution amending the Conflict-of-Interest Code of the City", 67),
        mark("A Resolution adopting the FY 2023-24 Annual Operating Budget", 74),
        mark("Authorize a budget appropriation from Measure HH reserves", 283),
      ],
      285,
      7,
      [
        { numbers: [], title: "Resolution amending the Conflict-of-Interest Code of the City", reportNames: [], text: "" },
        { numbers: [], title: "FY 2023-24 Annual Operating Budget & Capital Improvement Program", reportNames: [], text: "" },
        { numbers: [], title: "Authorize a budget appropriation from Measure HH reserves", reportNames: [], text: "" },
      ],
      [],
    );
    expect([rows(documents, 0), rows(documents, 1)]).toEqual([
      { reports: [["Resolution amending the Conflict-of-Interest Code of the City", 67, 73]], exhibits: [] },
      { reports: [["A Resolution adopting the FY 2023-24 Annual Operating Budget", 74, 282]], exhibits: [] },
    ]);
  });

  it("reads a section's number joined to a letter, without leading zeros or case", () => {
    const { documents } = packetOutlineItemDocuments(
      [
        mark("08-Warrants", 9),
        mark("09B-Intercare Amendment (2) PSA", 33, [mark("Attachment 1", 35)]),
        mark("6D - Authority to Advertise Community Center", 40),
      ],
      44,
      8,
      [
        item("8.", "WARRANTS"),
        { numbers: ["B.", "9B"], title: "Workers Compensation Claims Administration Intercare Amendment", reportNames: [], text: "" },
        item("6D.", "Authority to Advertise the Community Center Rental"),
      ],
      [],
    );
    expect(rows(documents, 0)?.reports).toEqual([["08-Warrants", 9, 32]]);
    expect(rows(documents, 1)).toEqual({
      reports: [["09B-Intercare Amendment (2) PSA", 33, 34]],
      exhibits: [["Attachment 1", 35, 39]],
    });
    expect(rows(documents, 2)?.reports).toEqual([["6D - Authority to Advertise Community Center", 40, 44]]);
  });

  it("joins each item to its earliest bookmark among equal joins", () => {
    const { documents } = packetOutlineItemDocuments(
      [mark("1. Warrants", 7), mark("1. Warrants", 9)],
      10,
      6,
      [item("1.", "Warrants")],
      [],
    );
    expect(rows(documents, 0)?.reports).toEqual([["1. Warrants", 7, 8]]);
  });
});
