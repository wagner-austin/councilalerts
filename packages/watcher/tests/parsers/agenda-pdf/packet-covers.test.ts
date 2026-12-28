import { describe, expect, it } from "vitest";

import {
  bookmarkCoveredDocuments,
  packetCovers,
  placeLostBookmarks,
  readCover,
} from "../../../src/parsers/agenda-pdf/packet-covers.js";
import type { PacketCover } from "../../../src/parsers/agenda-pdf/packet-covers.js";
import { mark } from "./_outline.js";

const REFER = "For additional information on this item, please refer to Item 6.0 (Consent Calendar Summary).";

const BLANK = "This page is intentionally blank.";

function pagesFrom(first: number, texts: readonly string[]): ReadonlyMap<number, string> {
  return new Map(texts.map((text, index) => [first + index, text]));
}

describe("readCover", () => {
  it("reads a page of an item's number and capitals as its cover", () => {
    expect(readCover("7.1 CANNABIS STOREFRONT RETAILER FEES", 163)).toEqual({
      number: "7.1",
      pageNumber: 163,
      title: "CANNABIS STOREFRONT RETAILER FEES",
      refersTo: null,
    });
    expect(readCover("8.1 BUSINESS REGISTRATION ORDINANCE (AGENDIZED BY COUNCILMEMBER MOORE) (NO REPORT)", 205)).toEqual({
      number: "8.1",
      pageNumber: 205,
      title: "BUSINESS REGISTRATION ORDINANCE (AGENDIZED BY COUNCILMEMBER MOORE) (NO REPORT)",
      refersTo: null,
    });
  });

  it("reads the item a consent item's cover sends the reader to", () => {
    expect(readCover(`6.1 CITY COUNCIL MINUTES ${REFER}`, 27)).toEqual({
      number: "6.1",
      pageNumber: 27,
      title: "CITY COUNCIL MINUTES",
      refersTo: "6.0",
    });
  });

  it("reads no document's page as a cover", () => {
    expect([
      readCover("ITEM 6.8 Page 1 of 12 AGREEMENT FOR CONSULTANT SERVICES BETWEEN THE CITY OF LAGUNA WOODS", 139),
      readCover("6.2 Investment earnings for the month of August", 41),
      readCover("6.2 1,204.55 3,117.20", 42),
      readCover(`6.1 ${"CITY COUNCIL MINUTES ".repeat(25)}`, 27),
    ]).toEqual([null, null, null, null]);
  });
});

describe("packetCovers", () => {
  it("lists the covers in page order, an item's first only", () => {
    const pages = pagesFrom(21, ["6.0 CONSENT CALENDAR SUMMARY", BLANK, "ITEM 6.0 Agenda Report", "6.1 CITY COUNCIL MINUTES", "6.0 CONSENT CALENDAR SUMMARY"]);
    expect(packetCovers(new Map([...pages].reverse())).map((cover) => [cover.number, cover.pageNumber])).toEqual([
      ["6.0", 21],
      ["6.1", 24],
    ]);
  });
});

describe("placeLostBookmarks", () => {

  const COVER_71: PacketCover = { number: "7.1", pageNumber: 163, title: "CANNABIS STOREFRONT RETAILER FEES", refersTo: null };

  const COVER_72: PacketCover = { number: "7.2", pageNumber: 183, title: "BUSINESS REGISTRATION ORDINANCE", refersTo: null };

  const PAGES_71 = pagesFrom(163, [
    "7.1 CANNABIS STOREFRONT RETAILER FEES",
    BLANK,
    "ITEM 7.1 CC 09-20-2023 RM ITEM 7.1 – AR Page 1 of 3 City of Laguna Woods Agenda Report",
    "ITEM 7.1 ITEM 7.1 – AR Page 2 of 3",
    "ITEM 7.1 CC 09-20-2023 RM ITEM 7.1 – AR Page 3 of 3",
    BLANK,
    "ITEM 7.1 – Attachment A R 23-XX 1 RESOLUTION NO. 23-XX",
    "ITEM 7.1 – Attachment A R 23-XX 2",
    "ITEM 7.1 – Attachment A R 23-XX 3",
    BLANK,
    "ITEM 7.1 – Exhibit A to Attachment A Page 1 of 1",
    BLANK,
    "ITEM 7.1 – Attachment B ITEM 7.1 Attachment B Cost of Service Analysis",
    BLANK,
    "CLEARSOURCE MEMORANDUM TO THE CITY OF LAGUNA WOODS 1",
    "CLEARSOURCE MEMORANDUM TO THE CITY OF LAGUNA WOODS 2",
    "CLEARSOURCE MEMORANDUM TO THE CITY OF LAGUNA WOODS 3",
    "City of Laguna Woods Cost of Service Study",
    "CLEARSOURCE MEMORANDUM TO THE CITY OF LAGUNA WOODS APPENDIX B",
    "Fee 1 Commercial Cannabis Permit",
    "7.2 ELECTRIC VEHICLE CHARGING STATION FEES",
  ]);

  it("places the lost report and resolution on the runs of stamps after the cover", () => {
    const outline = [
      mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", null),
      mark("7.1 - 2 - Resolution Proposed Cannabis Storefront Retailer Fees", null),
      mark("7.1 - 3 - Proposed Cannabis Storefront Retailers Fee Schedule", 173),
    ];
    expect(placeLostBookmarks(outline, [COVER_71, COVER_72], PAGES_71, 207).map((entry) => entry.pageNumber)).toEqual([165, 169, 173]);
  });

  it("places an item's only lost bookmark on the first page after its cover that is not blank, whatever the stamps", () => {
    const outline = [mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", null), mark("7.1 - 3 - Proposed Fee Schedule", 173)];
    expect(placeLostBookmarks(outline, [COVER_71], PAGES_71, 207).map((entry) => entry.pageNumber)).toEqual([165, 173]);
  });

  it("places only the first of lost bookmarks that do not number one for each run of stamps", () => {
    const outline = [
      mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", null),
      mark("7.1 - 2 - Resolution", null),
      mark("7.1 - 2b - Resolution Exhibit", null),
    ];

    expect(placeLostBookmarks(outline, [COVER_71, COVER_72], PAGES_71, 207).map((entry) => [entry.title, entry.pageNumber])).toEqual([
      ["7.1 - 2 - Resolution", null],
      ["7.1 - 2b - Resolution Exhibit", null],
      ["7.1 - 1 - AR Cannabis Storefront Retailer Fees", 165],
    ]);
  });

  it("places lost bookmarks in the order their titles number them, and moves each to where its page puts it", () => {

    const outline = [
      mark("6.2 - City Treasurer's Report", 41),
      mark("7.1 - 3 - Proposed Fee Schedule", 173),
      mark("7.1 - 2 - Resolution Proposed Cannabis Storefront Retailer Fees.pdf", null),
      mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees.pdf", null),
    ];
    expect(placeLostBookmarks(outline, [COVER_71, COVER_72], PAGES_71, 207).map((entry) => [entry.title, entry.pageNumber])).toEqual([
      ["6.2 - City Treasurer's Report", 41],
      ["7.1 - 1 - AR Cannabis Storefront Retailer Fees.pdf", 165],
      ["7.1 - 2 - Resolution Proposed Cannabis Storefront Retailer Fees.pdf", 169],
      ["7.1 - 3 - Proposed Fee Schedule", 173],
    ]);
  });

  it("places none of two or more lost bookmarks when one numbers no place among the item's", () => {
    const outline = [mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", null), mark("7.1 - Resolution", null)];
    expect(placeLostBookmarks(outline, [COVER_71, COVER_72], PAGES_71, 207)).toEqual(outline);
  });

  it("reads the item's bookmarks in outline order when one numbers no place, a lone lost one placed after the cover", () => {
    const outline = [mark("7.1 - AR Cannabis Storefront Retailer Fees.pdf", null), mark("7.1 - 3 - Proposed Fee Schedule", 173)];
    expect(placeLostBookmarks(outline, [COVER_71, COVER_72], PAGES_71, 207).map((entry) => entry.pageNumber)).toEqual([165, 173]);
  });

  it("places lost bookmarks after a placed one only where the stamps number one run for each and one for it", () => {
    const after = [
      mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", 165),
      mark("7.1 - 2 - Resolution Proposed Cannabis Storefront Retailer Fees", null),
      mark("7.1 - 3 - Proposed Fee Schedule", 173),
    ];
    expect(placeLostBookmarks(after, [COVER_71, COVER_72], PAGES_71, 207).map((entry) => entry.pageNumber)).toEqual([165, 169, 173]);
    const tooMany = [mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", 165), mark("7.1 - 2 - Resolution", null)];

    expect(placeLostBookmarks(tooMany, [COVER_71, COVER_72], PAGES_71, 207).map((entry) => entry.pageNumber)).toEqual([165, null]);
  });

  it("leaves a repeat of a bookmark, another item's, one with no cover, and one past the stamps alone", () => {
    const outline = [
      mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", 165),
      mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees.pdf", null),
      mark("8.1 - 1 - AR Business Registration", null),
      mark("Intentionally Blank.pdf", null, [mark("6.1 - 1 - 11-18-2020 LW Minutes.pdf", null)]),
    ];
    expect(placeLostBookmarks(outline, [COVER_71], PAGES_71, 207)).toEqual(outline);
  });

  it("passes over a bookmark of the item that opens a page outside its cover's pages", () => {

    const outline = [mark("7.1 - Cannabis Storefront Retailer Fees", 8), mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", null)];
    expect(placeLostBookmarks(outline, [COVER_71, COVER_72], PAGES_71, 207).map((entry) => entry.pageNumber)).toEqual([8, 165]);
  });

  it("refuses to read stamps from a page it was not given", () => {
    const pages = new Map([...PAGES_71].filter(([page]) => page !== 166));
    const outline = [mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", null)];
    expect(() => placeLostBookmarks(outline, [COVER_71, COVER_72], pages, 207)).toThrow(
      "PACKET_PAGE_UNREAD: page 166 of item 7.1's documents was not read",
    );
  });

  it("places nothing on a cover followed by blank pages alone", () => {
    const pages = pagesFrom(205, ["8.1 BUSINESS REGISTRATION ORDINANCE (NO REPORT)", BLANK, BLANK]);
    const outline = [mark("8.1 - 1 - AR Business Registration", null)];
    const cover = { number: "8.1", pageNumber: 205, title: "BUSINESS REGISTRATION ORDINANCE (NO REPORT)", refersTo: null };
    expect(placeLostBookmarks(outline, [cover], pages, 207)).toEqual(outline);
  });

  it("keeps none of a placed bookmark's children, which are its file's own headings", () => {

    const outline = [mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees.pdf", null, [mark("City of Laguna Woods", 165), mark("Agenda Report", 165)])];
    expect(placeLostBookmarks(outline, [COVER_71, COVER_72], PAGES_71, 207)).toEqual([
      mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees.pdf", 165),
    ]);
  });
});

describe("bookmarkCoveredDocuments", () => {

  const PAGES_2020 = pagesFrom(35, [
    "6.4 LOCAL AGENCY INVESTMENT FUND",
    BLANK,
    "ITEM 6.4 RESOLUTION NO. 20-XX A RESOLUTION OF THE CITY COUNCIL OF THE CITY OF LAGUNA",
    "ITEM 6.4 Investment Fund and may execute and deliver any and all documents",
    "6.5 CREDIT CARD, DEBIT CARD, AND PREPAID CARD PAYMENT PROCESSING SERVICES",
    BLANK,
    "ITEM 6.5 - Attachment A Open Edge Integration to Tyler Incode - Sole Source Letter",
    BLANK,
    "ITEM 6.5 - Attachment B 12-17-2019 (Rate Quote #: RQ-00824175)",
    BLANK,
    "6.6 EMPLOYEE LACTATION ACCOMMODATIONS POLICY",
    BLANK,
    "ITEM 6.6 RESOLUTION NO. 20-XX A RESOLUTION OF THE CITY COUNCIL",
    "ITEM 6.6 STATE OF CALIFORNIA ) COUNTY OF ORANGE ) ss.",
    "ITEM 6.6 – Exhibit A CITY OF LAGUNA WOODS ADMINISTRATIVE POLICY 4.15",
    "ITEM 6.6 – Exhibit A Manager based on the potential for substantial",
    BLANK,
    BLANK,
    "8.1 CITY COUNCIL MEETING SCHEDULE",
    BLANK,
    "ITEM 8.1 City of Laguna Woods Agenda Report",
  ]);

  it("bookmarks each run of an item's stamps after its cover when no bookmark opens one of its pages", () => {
    const outline = [mark("8.1 - 1 - AR City Council Meeting Schedule.pdf", 55)];
    const covers = packetCovers(PAGES_2020);

    expect(bookmarkCoveredDocuments(outline, covers, PAGES_2020, 55).map((entry) => [entry.title, entry.pageNumber, entry.children])).toEqual([
      ["6.4 - LOCAL AGENCY INVESTMENT FUND", 37, []],
      ["6.5 - Attachment A", 41, []],
      ["6.5 - Attachment B", 43, []],
      ["6.6 - EMPLOYEE LACTATION ACCOMMODATIONS POLICY", 47, []],
      ["6.6 - Exhibit A", 49, []],
      ["8.1 - 1 - AR City Council Meeting Schedule.pdf", 55, []],
    ]);
  });

  it("bookmarks an item whose only bookmark opens no page, and nothing after a cover with no page past it", () => {

    const pages = pagesFrom(249, [
      "8.1 CANNABIS RETAIL SALES BUSINESS REGULATIONS",
      BLANK,
      "ITEM 8.1 City of Laguna Woods Agenda Report",
      "ITEM 8.1 per square foot of floor area",
      "ITEM 8.1 – Attachment A DRAFT",
      BLANK,
      "8.2 FISCAL YEARS 2023-25 BUDGET AND WORK PLAN",
    ]);
    const outline = [mark("7.3 - 4 - Fee Schedule", 241), mark("Binder1.pdf", null, [mark("City of Laguna Woods", 251)])];

    expect(bookmarkCoveredDocuments(outline, packetCovers(pages), pages, 255).map((entry) => [entry.title, entry.pageNumber])).toEqual([
      ["7.3 - 4 - Fee Schedule", 241],
      ["Binder1.pdf", null],
      ["8.1 - CANNABIS RETAIL SALES BUSINESS REGULATIONS", 251],
      ["8.1 - Attachment A", 253],
    ]);
  });
});
