import { describe, expect, it } from "vitest";

import { itemizeAgendaLines } from "../../../src/parsers/agenda-pdf/itemize.js";
import { readAgendaLabel } from "../../../src/parsers/agenda-pdf/labels.js";
import { runInHeading, sectionName } from "../../../src/parsers/agenda-pdf/run-in-heading.js";
import { agendaLine, textLine } from "./_lines.js";

describe("runInHeading", () => {
  it("reads one to four capitalized words closed by a period as the section's name", () => {
    expect(
      [
        "Consent Calendar. All items listed on the Consent Calendar are considered to",
        "Public Hearings. The Public Hearing process includes a staff report",
        "New Business.",
        "Resolutions/Ordinances.",
      ].map(runInHeading),
    ).toEqual(["Consent Calendar", "Public Hearings", "New Business", "Resolutions/Ordinances"]);
  });

  it("reads none from a sentence with a word in lower case, a parenthesis, more than four words, or no period", () => {
    expect(
      [
        "Motion waiving reading in full of all Resolutions and Ordinances.",
        "Oral Communications (Part 1). Members of the public who wish to speak",
        "City Council Closed Session Report Today.",
        "Adjournment",
      ].map(runInHeading),
    ).toEqual([null, null, null, null]);
  });

  it("reads none from an abbreviation's period, as Seal Beach's 2024-01-22 item L.", () => {
    expect(
      [
        "Approving Cooperative Agreement No. C-3-3058 with Orange County Transportation Authority",
        "Main St. Improvements",
        "Agreement With Acme Inc. for Services",
        "Report of Agreement Nos. 12 and 13",
      ].map(runInHeading),
    ).toEqual([null, null, null, null]);
  });

});

describe("sectionName", () => {
  const roman = readAgendaLabel(textLine(100, 57, "IV. CLOSED SESSION"));
  const numbered = readAgendaLabel(textLine(120, 57, "2. CITY REPRESENTATION"));

  it("reads a roman section's words in capitals before a spaced dash as its name, as Newport Beach's 2022-03-08 IV.", () => {
    expect(
      [
        "CLOSED SESSION - After Study Session - Council Chambers Conference Room",
        "ADJOURNMENT — In memory of Morgan Ellis",
        "Balboa Boulevard Pavement Rehabilitation (Project No. 22R11) — Approval",
        "CLOSED SESSION-After Study Session",
        "Consent Calendar. All items listed",
        "CLOSED SESSION I After Study Session I Council Chambers Conference Room",
        "PHASE I IMPROVEMENTS",
      ].map((title) => (roman === null ? "unread" : sectionName(roman, title))),
    ).toEqual(["CLOSED SESSION", "ADJOURNMENT", null, null, "Consent Calendar", "CLOSED SESSION", null]);
  });

  it("reads none before a dash in a numbered item's title, as Fullerton's 2021-02-02 item 2., and its first sentence still", () => {
    expect(
      [
        "CITY REPRESENTATION - REGIONAL ADVISORY BODIES AND WORKGROUPS",
        "CONFERENCE WITH REAL PROPERTY NEGOTIATOR - Per Government Code Section 54956.8",
        "New Business.",
      ].map((title) => (numbered === null ? "unread" : sectionName(numbered, title))),
    ).toEqual([null, null, "New Business"]);
  });
});

describe("itemizeAgendaLines: a section named in its first sentence", () => {
  it("nests the lettered items under it, filed under its name, their recommendations and page references their own text", () => {
    const items = itemizeAgendaLines([
      agendaLine({ y: 100, segments: [{ left: 72, text: "1. Consent Calendar. All items listed on the Consent Calendar are considered to" }] }),
      agendaLine({ y: 114, segments: [{ left: 108, text: "be routine and will be enacted by one motion without discussion." }] }),
      agendaLine({ y: 140, segments: [{ left: 108, text: "A." }, { left: 144, text: "City Council Minutes" }] }),
      agendaLine({ y: 166, segments: [{ left: 144, text: "(1)" }, { left: 180, text: "Approve the City Council Regular Meeting Minutes of May 19, 2020." }] }),
      agendaLine({ y: 192, segments: [{ left: 108, text: "B." }, { left: 144, text: "Contract Award – Arenoso Lane Sewer Pages 6C-1 through 6C-163" }] }),
      agendaLine({ y: 218, segments: [{ left: 144, text: "1." }, { left: 180, text: "Approve the plans and specifications." }] }),
      agendaLine({ y: 244, segments: [{ left: 72, text: "2. Public Hearings. The Public Hearing process includes a staff report." }] }),
      agendaLine({ y: 270, segments: [{ left: 108, text: "A." }, { left: 144, text: "Code Amendment – Regulation of Leaf Blowers Page 7A-1" }] }),
      agendaLine({ y: 296, segments: [{ left: 72, text: "3. Adjournment." }] }),
    ]);
    expect(items.map((item) => [item.sectionNumber, item.number, item.section, item.title])).toEqual([
      ["1.", "A.", "Consent Calendar", "City Council Minutes"],
      ["1.", "B.", "Consent Calendar", "Contract Award – Arenoso Lane Sewer"],
      ["2.", "A.", "Public Hearings", "Code Amendment – Regulation of Leaf Blowers"],
      [null, "3.", null, "Adjournment."],
    ]);
  });
});
