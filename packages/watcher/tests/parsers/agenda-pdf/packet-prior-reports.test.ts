import { describe, expect, it } from "vitest";

import {
  nestPriorReports,
  outlineAgendaDates,
  ownAgendaDate,
  printedAgendaDate,
} from "../../../src/parsers/agenda-pdf/packet-prior-reports.js";
import type { PdfOutlineEntry } from "@councilalerts/shared";

const BILLBOARDS =
  "UNIA CITY OF FOUNTAIN VALLEY CITY COUNCIL ANICEPLACE TOLIVE COF RI TORATED JUNED.1957 COUNCIL ACTION REQUEST COUNTY, E To: " +
  "Honorable Mayor and Agenda Date: August 18, 2020 Members of the City Council SUBJECT: Billboards on City-owned and/or Private " +
  "Properties Options DISCUSSION: At the May 19, 2020";
const CLEAR_CHANNEL =
  "OUNTAI CITY OF FOUNTAIN VALLEY l CITY COUNCIL NICE PLACE TOLIVE V DXLONCATLE COUNCIL ACTION REQUEST JUNE 13.1951 COUNTY, EUE " +
  "To: Honorable Mayor and Agenda Date: December 15, 2015 Members of the City Council SUBJECT: Clear Channel Outdoor = " +
  "Development and Relocation Agreement and Lease Agreement fo";
const RECORDS =
  "CITY OF FOUNTAIN VALLEY CITY COUNCIL NICE PLACETOLIVE NOORIURATEL COUNCIL ACTION REQUEST JUNE 13.1951 COUNTY, ENLE To: " +
  "Honorable Mayor and Agenda Date: August 18, 2020 Members of the City Council SUBJECT: REQUEST TO DESTROY";

const PAGES: ReadonlyMap<number, string> = new Map([
  [6, BILLBOARDS],
  [9, CLEAR_CHANNEL],
  [23, RECORDS],
]);

const mark = (title: string, pageNumber: number | null): PdfOutlineEntry => ({ title, pageNumber, children: [] });

const OUTLINE = [mark("Billboards on City-owned and/or Private Properties Options", 6), mark("Clear Channel Outdoor = Development", 9)];

describe("printedAgendaDate", () => {
  it("reads the agenda date a council action request's heading prints, as OCR read it", () => {
    expect([printedAgendaDate(BILLBOARDS), printedAgendaDate(CLEAR_CHANNEL)]).toEqual(["2020-08-18", "2015-12-15"]);
  });

  it("reads none from a page printing no agenda date, one past the heading, or one naming no date", () => {
    expect(printedAgendaDate("MINUTES OF THE CITY COUNCIL Tuesday, August 11, 2020")).toBeNull();
    expect(printedAgendaDate(`${"x".repeat(600)} Agenda Date: August 18, 2020`)).toBeNull();
    expect(printedAgendaDate("Agenda Date: to be set Members of the City Council")).toBeNull();
  });
});

describe("outlineAgendaDates", () => {
  it("reads each bookmark's first page, and none for a bookmark opening no page or a page not read", () => {
    expect(outlineAgendaDates([...OUTLINE, mark("Agenda", null), mark("Unread", 40)], PAGES)).toEqual([
      "2020-08-18",
      "2015-12-15",
      null,
      null,
    ]);
  });
});

describe("ownAgendaDate", () => {
  it("is the date more reports print than any other", () => {
    expect(ownAgendaDate(["2020-08-18", "2015-12-15", null, "2020-08-18"])).toBe("2020-08-18");
  });

  it("is none when no report prints one, or two dates are printed equally often", () => {
    expect([ownAgendaDate([null]), ownAgendaDate(["2020-08-18", "2015-12-15"])]).toEqual([null, null]);
  });
});

describe("nestPriorReports", () => {
  it("nests a free report printed for another meeting under the report bound before it (the 2015 Clear Channel report)", () => {
    const nested = nestPriorReports([...OUTLINE, mark("REQUEST TO DESTROY", 23)], PAGES, ["Clear Channel Outdoor = Development"], "2020-08-18");
    expect(nested.map((entry) => [entry.title, entry.pageNumber, entry.children.map((child) => [child.title, child.pageNumber])])).toEqual([
      ["Billboards on City-owned and/or Private Properties Options", 6, [["Clear Channel Outdoor = Development", 9]]],
      ["REQUEST TO DESTROY", 23, []],
    ]);
  });

  it("nests an undated report bound right after a nested one with it (the 2020-06-16 packet's Notice of Exemption)", () => {

    const pages: ReadonlyMap<number, string> = new Map([
      [53, "COUNCIL ACTION REQUEST To: Honorable Mayor and Agenda Date: June 16, 2020 Members of the City Council SUBJECT: Second Reading and Adoption of an Ordinance approving Code Amendment No. 20-02"],
      [55, "COUNCIL ACTION REQUEST To: Honorable Mayor and Agenda Date: June 2, 2020 Members of the City Council SUBJECT: Public Hearing and Introduction: Code Amendment No. 20-02"],
      [69, "CITY OF FOUNTAIN VALLEY Planning Department 10200 Slater Avenue, Fountain Valley, CA 92708 Notice of Exemption TO: Office of Planning and Research FROM: City of Fountain Valley"],
      [71, "COUNCIL ACTION REQUEST To: Honorable Mayor and Agenda Date: June 16, 2020 Members of the City Council SUBJECT: Second Reading and Adoption of an Ordinance approving Code Amendment No. 20-04"],
    ]);
    const outline = [mark("Second Reading 20-02", 53), mark("Public Hearing 20-02", 55), mark("Report, page 69", 69), mark("Second Reading 20-04", 71)];
    const free = ["Second Reading 20-02", "Public Hearing 20-02", "Report, page 69", "Second Reading 20-04"];
    const nested = nestPriorReports(outline, pages, free, "2020-06-16");
    expect(nested.map((entry) => [entry.title, entry.children.map((child) => child.title)])).toEqual([
      ["Second Reading 20-02", ["Public Hearing 20-02", "Report, page 69"]],
      ["Second Reading 20-04", []],
    ]);

    expect(nestPriorReports([mark("Second Reading 20-02", 53), mark("Report, page 69", 69)], pages, free, "2020-06-16")).toHaveLength(2);
  });

  it("keeps a report the join placed, one printing the meeting's date or none, the first, and every one when the date is not known", () => {

    expect(nestPriorReports(OUTLINE, PAGES, [], "2020-08-18")).toBe(OUTLINE);
    const own = [mark("Billboards on City-owned and/or Private Properties Options", 6), mark("REQUEST TO DESTROY", 23), mark("Exhibit", 30)];
    expect(nestPriorReports(own, PAGES, ["REQUEST TO DESTROY", "Exhibit"], "2020-08-18")).toBe(own);
    const first = [mark("Clear Channel Outdoor = Development", 9), mark("REQUEST TO DESTROY", 23)];
    expect(nestPriorReports(first, PAGES, ["Clear Channel Outdoor = Development"], "2020-08-18")).toBe(first);
    expect(nestPriorReports(OUTLINE, PAGES, ["Clear Channel Outdoor = Development"], null)).toBe(OUTLINE);
  });
});
