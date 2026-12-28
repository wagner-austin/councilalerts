import { describe, expect, it } from "vitest";

import {
  AGENDA_PARAGRAPH_GAP,
  agendaColumnTolerance,
  endsHere,
  opensRecommendation,
  opensSpeakerList,
  recommendsBetween,
  runsOnFromParagraph,
  sessionOpensBetween,
  titleColumn,
} from "../../../src/parsers/agenda-pdf/line-neighbours.js";
import { agendaLine, textLine } from "./_lines.js";

describe("agendaColumnTolerance", () => {
  it("measures a column in line heights, 4.8 points at 12-point type", () => {
    expect(agendaColumnTolerance(12)).toBeCloseTo(4.8);
    expect(agendaColumnTolerance(24)).toBeCloseTo(9.6);
  });

  it("measures a paragraph's leading as 1.6 line heights", () => {
    expect(AGENDA_PARAGRAPH_GAP).toBe(1.6);
  });
});

describe("opensRecommendation", () => {
  it("reads a list under a recommendation as the item's text", () => {
    const lines = [textLine(100, 72, "Staff recommends that the City Council:"), textLine(115, 108, "1. Approve the agreement")];
    expect(opensRecommendation(lines, 1)).toBe(true);
  });

  it("reads La Habra's That the City Council: as a recommendation, and not a sentence that runs on", () => {
    const under = (lead: string): boolean => opensRecommendation([textLine(100, 93, lead), textLine(124, 93, "A. Receive and file")], 1);
    expect([
      under("That the City Council:"),
      under("That the City Council, Agency and Authorities:"),
      under("That the City Council receive and file the annual report"),
    ]).toEqual([true, true, false]);
  });

  it("reads a label under any other line, or on the first line, as no recommendation", () => {
    const lines = [textLine(100, 72, "CONSENT CALENDAR"), textLine(115, 108, "1. Approve the agreement")];
    expect([opensRecommendation(lines, 0), opensRecommendation(lines, 1)]).toEqual([false, false]);
  });
});

describe("opensSpeakerList", () => {
  it("reads La Habra's and Westminster's leads as opening a list of who spoke or wrote", () => {
    const under = (lead: string): boolean => opensSpeakerList([textLine(100, 72, lead), textLine(113, 72, "1. Mr. J. Doe")], 1);
    expect([
      under("The following spoke in opposition to this item:"),
      under(" E-Comments Received"),
      under("PUBLIC COMMENTS"),
    ]).toEqual([true, true, false]);
  });

  it("reads a label on the first line as opening none", () => {
    expect(opensSpeakerList([textLine(100, 72, "1. Jane Doe")], 0)).toBe(false);
  });
});

describe("recommendsBetween", () => {

  const item8 = [
    textLine(309, 72, "8. CALRECYCLE COMPETITIVE GRANT PROGRAM AUTHORIZATION"),
    textLine(323, 108, "Public Services Department"),
    textLine(350, 108, "RECOMMENDATION:"),
    textLine(378, 108, "Staff recommends that the City Council:"),
    textLine(405, 108, "Adopt Resolution No. 2020-xx:"),
    textLine(433, 108, "1. Authorizing City staff to submit applications"),
  ];

  it("reads a recommendation printed anywhere between an item's label and a later one", () => {
    expect(recommendsBetween(item8, 0, 5)).toBe(true);
    expect(recommendsBetween([textLine(100, 72, "4. CONSENT CALENDAR"), textLine(120, 72, "Recommended Action: Approve"), textLine(140, 108, "A.")], 0, 2)).toBe(true);
  });

  it("reads no recommendation from a section's own lines, a sentence that only mentions one, or the labels' own lines", () => {
    const section = [
      textLine(100, 72, "10. CONSENT CALENDAR"),
      textLine(120, 108, "All items are approved by one motion, as staff has recommended."),
      textLine(140, 108, "A. Warrants"),
    ];
    expect(recommendsBetween(section, 0, 2)).toBe(false);
    expect(recommendsBetween(item8, 2, 3)).toBe(false);
    expect(recommendsBetween(item8, 4, 5)).toBe(false);
  });
});

describe("sessionOpensBetween", () => {
  it("finds a session's opening strictly between two lines, as La Habra's regular meeting after its closed session", () => {
    const lines = [
      textLine(100, 72, "III. ADJOURNMENT:"),
      textLine(130, 72, "REGULAR MEETING 6:30 P.M.:"),
      textLine(160, 72, "I. PROCLAMATIONS/PRESENTATIONS:"),
    ];
    expect([sessionOpensBetween(lines, 0, 2), sessionOpensBetween(lines, 1, 2), sessionOpensBetween(lines, 0, 1)]).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe("titleColumn", () => {
  it("reads a title's left edge when the label is set apart from it, as La Habra's 1. at 72 and its title at 108", () => {
    const apart = agendaLine({ y: 100, segments: [{ left: 72, text: "1." }, { left: 108, text: "PROCEDURAL WAIVER" }] });
    expect(titleColumn([apart], 0)).toBe(108);
  });

  it("reads none when the label runs into its title, alone or before a tabbed column", () => {
    const runIn = textLine(100, 90, "2. Consider establishing campaign contribution limits");
    const tabbed = agendaLine({ y: 100, segments: [{ left: 72, text: "4. Warrants" }, { left: 480, text: "(Finance)" }] });
    expect([titleColumn([runIn], 0), titleColumn([tabbed], 0)]).toEqual([null, null]);
  });
});

describe("runsOnFromParagraph", () => {
  it("runs an upper-case line on from the sentence-case line set solid over it, as Aliso Viejo's public comment", () => {
    const lines = [
      textLine(100, 72, "Speakers are asked to keep remarks brief. COMMENTS ARE LIMITED TO"),
      textLine(114, 72, "THREE MINUTES PER SPEAKER."),
    ];
    expect(runsOnFromParagraph(lines, 1)).toBe(true);
  });

  it("runs no heading on from a line that stopped short of the margin, as Seal Beach's 2020-03-26 list over CLOSED SESSION", () => {
    const lines = [
      textLine(86, 72, "Those members of the public wishing to provide comment are asked to send comments"),
      textLine(100, 72, "Supplemental Communication from Jordan Taylor"),
      textLine(114, 72, "CLOSED SESSION"),
    ];
    expect(runsOnFromParagraph(lines, 2)).toBe(false);
  });

  it("runs no line on from a label, a heading, a closed sentence, another column, page or paragraph, or nothing", () => {
    const under = (above: ReturnType<typeof textLine>): boolean =>
      runsOnFromParagraph([above, textLine(114, 72, "THREE MINUTES PER SPEAKER.")], 1);
    expect([
      runsOnFromParagraph([textLine(114, 72, "THREE MINUTES PER SPEAKER.")], 0),
      under(textLine(100, 72, "1. Public comments are limited to")),
      under(textLine(100, 72, "PUBLIC COMMENTS")),
      under(textLine(100, 72, "Speakers are asked to keep remarks brief.")),
      under(textLine(100, 108, "Speakers are asked to keep remarks brief, and")),
      under(textLine(100, 72, "Speakers are asked to keep remarks brief, and", 2)),
      under(textLine(80, 72, "Speakers are asked to keep remarks brief, and")),
    ]).toEqual([false, false, false, false, false, false, false]);
  });
});

describe("endsHere", () => {
  it("ends the agenda at a line no label follows on its page", () => {
    const lines = [textLine(100, 72, "10. ADJOURNMENT"), textLine(130, 72, "Posted by the City Clerk"), textLine(100, 72, "1. Exhibit", 2)];
    expect(endsHere(lines, 0)).toBe(true);
  });

  it("does not end it where a label follows on the same page", () => {
    const lines = [textLine(100, 72, "ADJOURNMENT TO CLOSED SESSION"), textLine(130, 72, "11. Conference with Legal Counsel")];
    expect(endsHere(lines, 0)).toBe(false);
  });
});
