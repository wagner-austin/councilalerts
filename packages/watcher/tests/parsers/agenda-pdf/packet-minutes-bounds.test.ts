import { describe, expect, it } from "vitest";

import { boundApprovedMinutes } from "../../../src/parsers/agenda-pdf/packet-minutes-bounds.js";
import type { OpenedDocument } from "../../../src/parsers/agenda-pdf/packet-minutes-bounds.js";
import { reportOutline } from "../../../src/parsers/agenda-pdf/report-first-pages.js";
import type { PdfOutlineEntry } from "@councilalerts/shared";

const DAY = "2024-09-23";
const ATTESTATION = "Approved: ____ Schelly Sustarsic, Mayor Attested: ____ Gloria D. Harper, City Clerk";
const MEMO = "Approval of the September 23, 2024 City Council Minutes";

const WARRANTS = "Warrant Listing for Council Meeting 10/14/2024";

function packetPages(last: number, printed: Readonly<Record<number, string>>): ReadonlyMap<number, string> {
  const pages = new Map<number, string>();
  for (let page = 5; page <= last; page += 1) {
    pages.set(page, printed[page] ?? "");
  }
  return pages;
}

function report(title: string, pageNumber: number): OpenedDocument {
  return { title, pageNumber, day: null };
}

function minutes(pageNumber: number, day: string = DAY): OpenedDocument {
  return { title: `Minutes of ${day}`, pageNumber, day };
}

function entry(title: string, pageNumber: number, children: readonly PdfOutlineEntry[] = []): PdfOutlineEntry {
  return { title, pageNumber, children };
}

describe("boundApprovedMinutes", () => {
  it("ends the minutes at their attestation, opening the next page, and binds them behind the memo naming their day", () => {
    const pages = packetPages(40, { 13: ATTESTATION, 14: WARRANTS });
    expect(boundApprovedMinutes([report(MEMO, 7), minutes(9), report("Notice of Completion", 33)], pages)).toEqual([
      entry(MEMO, 7, [entry(`Minutes of ${DAY}`, 9)]),
      entry("Document, page 14", 14),
      entry("Notice of Completion", 33),
    ]);
  });

  it("opens nothing when the attestation's page is the last before the next document, or there is none", () => {
    const opened = [report(MEMO, 7), minutes(9), report("Notice of Completion", 33)];
    const bound = [entry(MEMO, 7, [entry(`Minutes of ${DAY}`, 9)]), entry("Notice of Completion", 33)];

    expect(boundApprovedMinutes(opened, packetPages(40, { 32: ATTESTATION, 33: "NOTICE OF COMPLETION", 34: "Attachment A" }))).toEqual(bound);
    expect(boundApprovedMinutes(opened, packetPages(40, {}))).toEqual(bound);
  });

  it("opens a page after the attestation of the packet's last minutes, and none past its last page", () => {
    expect(boundApprovedMinutes([minutes(9)], packetPages(40, { 13: ATTESTATION, 14: WARRANTS }))).toEqual([
      entry(`Minutes of ${DAY}`, 9),
      entry("Document, page 14", 14),
    ]);
    expect(boundApprovedMinutes([minutes(9)], packetPages(40, { 40: ATTESTATION }))).toEqual([entry(`Minutes of ${DAY}`, 9)]);
  });

  it("opens no document on a blank page after the attestation, and opens the first page after it that prints text", () => {

    expect(
      boundApprovedMinutes([minutes(7, "2020-06-02"), report("Bus Shelter Passenger Amenities", 17)], packetPages(40, { 15: ATTESTATION })),
    ).toEqual([entry("Minutes of 2020-06-02", 7), entry("Bus Shelter Passenger Amenities", 17)]);

    expect(boundApprovedMinutes([minutes(9), report("Notice of Completion", 33)], packetPages(40, { 13: ATTESTATION, 15: "015", 16: WARRANTS }))).toEqual([
      entry(`Minutes of ${DAY}`, 9),
      entry("Document, page 16", 16),
      entry("Notice of Completion", 33),
    ]);
  });

  it("reads no attestation past the next document's first page as the minutes'", () => {
    expect(boundApprovedMinutes([minutes(9), report("Warrants", 12)], packetPages(40, { 14: ATTESTATION }))).toEqual([
      entry(`Minutes of ${DAY}`, 9),
      entry("Warrants", 12),
    ]);
  });

  it("ends one-page minutes on their own page, and reads the first attestation from their first page on", () => {
    expect(boundApprovedMinutes([minutes(9), report("Warrants", 20)], packetPages(40, { 9: ATTESTATION, 10: WARRANTS }))).toEqual([
      entry(`Minutes of ${DAY}`, 9),
      entry("Document, page 10", 10),
      entry("Warrants", 20),
    ]);
    const pages = packetPages(40, { 8: ATTESTATION, 11: ATTESTATION, 12: WARRANTS, 13: ATTESTATION });
    expect(boundApprovedMinutes([report("Resolution", 7), minutes(9), report("Warrants", 20)], pages)).toEqual([
      entry("Resolution", 7),
      entry(`Minutes of ${DAY}`, 9),
      entry("Document, page 12", 12),
      entry("Warrants", 20),
    ]);
  });

  it("ends no report at an attestation it prints", () => {
    expect(boundApprovedMinutes([report("Resolution 7566", 7), report("Warrants", 20)], packetPages(40, { 8: ATTESTATION }))).toEqual([
      entry("Resolution 7566", 7),
      entry("Warrants", 20),
    ]);
  });

  it("binds minutes behind no report that does not name their day, no minutes and no document after an attestation", () => {
    expect(boundApprovedMinutes([report("Mayoral Rotation", 7), minutes(9)], packetPages(40, {}))).toEqual([
      entry("Mayoral Rotation", 7),
      entry(`Minutes of ${DAY}`, 9),
    ]);
    expect(boundApprovedMinutes([minutes(9), minutes(10)], packetPages(40, {}))).toEqual([
      entry(`Minutes of ${DAY}`, 9),
      entry(`Minutes of ${DAY}`, 10),
    ]);
    expect(boundApprovedMinutes([report(MEMO, 7), minutes(9), minutes(12)], packetPages(40, { 10: ATTESTATION, 11: WARRANTS }))).toEqual([
      entry(MEMO, 7, [entry(`Minutes of ${DAY}`, 9)]),
      entry("Document, page 11", 11),
      entry(`Minutes of ${DAY}`, 12),
    ]);
  });

  it("binds each day's minutes behind the one memo naming both days", () => {
    const memo = "Receive and file minutes from the meetings held on January 11, 2022, and January 25, 2022";
    expect(boundApprovedMinutes([report(memo, 39), minutes(40, "2022-01-11"), minutes(50, "2022-01-25")], packetPages(64, {}))).toEqual([
      entry(memo, 39, [entry("Minutes of 2022-01-11", 40), entry("Minutes of 2022-01-25", 50)]),
    ]);
  });
});

describe("reportOutline", () => {
  const memo =
    "AGENDA STAFF REPORT DATE: October 14, 2024 TO: Honorable Mayor and City Council FROM: Gloria D. Harper, City Clerk " +
    `SUBJECT: ${MEMO} SUMMARY OF REQUEST: That the City Council approve the minutes.`;
  const sealBeach = "Seal Beach, California September 23, 2024 The City Council met in Regular Session at 7:05 p.m.";

  const nextReport =
    "AGENDA STAFF REPORT DATE: October 14, 2024 TO: Honorable Mayor FROM: Iris Lee SUBJECT: Notice of Completion BACKGROUND " +
    `${"x".repeat(250)} See Page 2 of Attachment A.`;

  it("opens minutes on the sentence saying the body met, ended at their attestation and bound behind the memo", () => {
    const pages = packetPages(40, { 7: memo, 9: sealBeach, 13: ATTESTATION, 14: WARRANTS, 33: nextReport });
    expect(reportOutline(pages, new Set([DAY]))).toEqual([
      entry(MEMO, 7, [entry("Minutes - September 23, 2024", 9)]),
      entry("Document, page 14", 14),
      entry("Notice of Completion", 33),
    ]);
  });

  it("reads a report that says the body met as a report, and minutes' own heading as minutes", () => {
    const reportMet = "STAFF REPORT TO: City Council FROM: City Clerk SUBJECT: September 23, 2024 the City Council met in Regular Session BACKGROUND";
    const heading = "MINUTES OF THE CITY COUNCIL Tuesday, March 3, 2026";
    expect(reportOutline(packetPages(20, { 7: reportMet, 12: heading }), new Set([DAY, "2026-03-03"]))).toEqual([
      entry("September 23, 2024 the City Council met in Regular Session", 7),
      entry("Minutes - March 3, 2026", 12),
    ]);
  });
});
