import { describe, expect, it } from "vitest";

import {
  AgendaLabelKind,
  isAgendaHeading,
  isAgendaHeadingLine,
  isClosedText,
  isUpperCaseText,
  readAgendaLabel,
  opensSession,
} from "../../../src/parsers/agenda-pdf/labels.js";
import { agendaLine, textLine } from "./_lines.js";

describe("readAgendaLabel", () => {
  it("reads a numbered item with its title", () => {
    expect(readAgendaLabel(textLine(100, 72, "2. Approval of Council Minutes"))).toEqual({
      kind: AgendaLabelKind.Number,
      family: "number",
      value: 2,
      path: [2],
      printed: "2.",
      rest: "Approval of Council Minutes",
      left: 72,
      height: 12,
      tabbed: false,
    });
  });

  it("reads a label an OCR layer misread, as Laguna Hills's 2021-05-11 agenda prints 5 and 5.5", () => {

    const labelOf = (text: string): readonly [string, readonly number[]] | null => {
      const label = readAgendaLabel(agendaLine({ y: 100, segments: [{ left: 72, text }, { left: 120, text: "PLANNING AGENCY" }] }));
      return label === null ? null : [label.printed, label.path];
    };
    expect([labelOf("•5."), labelOf("S.S."), labelOf("5.S.1")]).toEqual([
      ["5.", [5]],
      ["5.5.", [5, 5]],
      ["5.5.1", [5, 5, 1]],
    ]);

    expect(labelOf("S.")).toEqual(["S.", []]);
  });

  it("reads a dotted outline number with or without its dot, and the OCR layer's spaced dot", () => {
    const plain = readAgendaLabel(textLine(100, 72, "4.1 Approval of Minutes"));
    const dotted = readAgendaLabel(textLine(100, 72, "7.2.1. Fourth of July Event"));
    const spaced = readAgendaLabel(textLine(100, 72, "7 .1. Mayor Pro Tempore Pezold"));
    expect([plain?.kind, plain?.path, plain?.value, plain?.printed]).toEqual([
      AgendaLabelKind.Dotted,
      [4, 1],
      1,
      "4.1",
    ]);
    expect([dotted?.path, dotted?.printed]).toEqual([[7, 2, 1], "7.2.1."]);
    expect([spaced?.path, spaced?.printed, spaced?.rest]).toEqual([[7, 1], "7.1.", "Mayor Pro Tempore Pezold"]);
  });

  it("reads a lettered sub-label as a dotted path under its section's number, and none under section zero", () => {
    const first = readAgendaLabel(textLine(100, 72, "1.a. Community Spotlight in recognition of City employee"));
    const fourth = readAgendaLabel(textLine(130, 72, "3.d. Receive and file minutes from the meetings held on December 10,"));
    expect(first).toEqual({
      kind: AgendaLabelKind.Dotted,
      family: "dotted",
      value: 1,
      path: [1, 1],
      printed: "1.a.",
      rest: "Community Spotlight in recognition of City employee",
      left: 72,
      height: 12,
      tabbed: false,
    });
    expect([fourth?.path, fourth?.value, fourth?.printed]).toEqual([[3, 4], 4, "3.d."]);
    expect(readAgendaLabel(textLine(160, 72, "0.a. Nothing"))).toBeNull();
  });

  it("reads a prefixed closed-session label in its own family", () => {
    const label = readAgendaLabel(textLine(100, 72, "CS-3. CONFERENCE WITH REAL PROPERTY NEGOTIATIONS"));
    expect([label?.kind, label?.family, label?.value, label?.printed]).toEqual([
      AgendaLabelKind.Prefixed,
      "prefixed:CS",
      3,
      "CS-3.",
    ]);
  });

  it("reads two capitals run into their number as a prefix, and three or one as none", () => {

    const label = readAgendaLabel(textLine(100, 92, "SS1. Clarification of Items on the Consent Calendar"));
    expect([label?.kind, label?.family, label?.value, label?.printed, label?.rest]).toEqual([
      AgendaLabelKind.Prefixed,
      "prefixed:SS",
      1,
      "SS1.",
      "Clarification of Items on the Consent Calendar",
    ]);
    expect([readAgendaLabel(textLine(120, 92, "ABC1. Three capitals")), readAgendaLabel(textLine(140, 92, "B1. One capital"))]).toEqual([
      null,
      null,
    ]);
  });

  it("reads a letter counting from A, its title in the next segment", () => {
    const label = readAgendaLabel(
      agendaLine({ y: 100, segments: [{ left: 108, text: "B." }, { left: 144, text: "Second Reading" }] }),
    );
    expect([label?.kind, label?.value, label?.path, label?.rest, label?.tabbed]).toEqual([
      AgendaLabelKind.Letter,
      2,
      [],
      "Second Reading",
      false,
    ]);
  });

  it("marks a title that ends at a tab stop, and reads a lone letter", () => {
    const tabbed = readAgendaLabel(
      agendaLine({
        y: 100,
        segments: [
          { left: 72, text: "A. Approval of Minutes" },
          { left: 480, text: "(City Clerk)" },
        ],
      }),
    );
    const lone = readAgendaLabel(textLine(100, 108, "C."));
    expect([tabbed?.rest, tabbed?.tabbed]).toEqual(["Approval of Minutes (City Clerk)", true]);
    expect([lone?.rest, lone?.tabbed, lone?.value]).toEqual(["", false, 3]);
  });

  it("reads a title split at a stretched word space as one title, not a title and its note", () => {

    const split = (gap: number): ReturnType<typeof readAgendaLabel> =>
      readAgendaLabel(
        agendaLine({
          y: 367,
          height: 13.8,
          segments: [
            { left: 107.6, text: "4.a." },
            { left: 143.9, text: "Adoption of a Resolution" },

            { left: 309.5 + gap, text: "to adopt a Vehicle Miles Traveled" },
          ],
        }),
      );
    expect([split(8.5)?.rest, split(8.5)?.tabbed]).toEqual(["Adoption of a Resolution to adopt a Vehicle Miles Traveled", false]);

    expect(split(14)?.tabbed).toBe(true);
  });

  it("reads a bare integer only when a tab stop separates it from its title", () => {
    const tabbed = readAgendaLabel(
      agendaLine({ y: 100, segments: [{ left: 108, text: "1" }, { left: 126, text: "Public Safety Workshop" }] }),
    );
    expect([tabbed?.printed, tabbed?.rest]).toEqual(["1", "Public Safety Workshop"]);
    expect(readAgendaLabel(textLine(760, 300, "2"))).toBeNull();
    expect(readAgendaLabel(textLine(100, 72, "2 Approve the budget"))).toBeNull();
  });

  it("reads no label from a zero, plain text or a line with no segments", () => {
    expect(readAgendaLabel(textLine(100, 72, "0. Nothing"))).toBeNull();
    expect(readAgendaLabel(textLine(100, 72, "0A. Nothing"))).toBeNull();
    expect(readAgendaLabel(textLine(100, 72, "4.0 Nothing"))).toBeNull();
    expect(readAgendaLabel(textLine(100, 72, "Recommended Action: approve"))).toBeNull();
    expect(readAgendaLabel(agendaLine({ y: 100, segments: [] }))).toBeNull();
  });
});

describe("isAgendaHeading", () => {
  it("accepts upper-case lines, judging only the letters before a parenthesis", () => {
    expect(isAgendaHeading("CONSENT CALENDAR (12 Items)")).toBe(true);
    expect(isAgendaHeading("PUBLIC COMMENTS (Closed Session matters only)")).toBe(true);
    expect(isAgendaHeading("CALL TO ORDER 5:00 p.m.")).toBe(true);
  });

  it("refuses sentences, short marks and overlong lines", () => {
    expect(isAgendaHeading("INVOCATION: Pastor Alex Morgan")).toBe(false);
    expect(isAgendaHeading("A.")).toBe(false);
    expect(isAgendaHeading("A".repeat(141))).toBe(false);
  });
});

describe("isUpperCaseText and isClosedText", () => {
  it("judges case however long the text, and lets text with no letter before a parenthesis pass", () => {
    expect(isUpperCaseText("A".repeat(141))).toBe(true);
    expect(isUpperCaseText("SITE DEVELOPMENT PERMIT SDP-")).toBe(true);
    expect(isUpperCaseText("$3,055")).toBe(true);
    expect(isUpperCaseText("(Continued from November 19)")).toBe(true);
    expect(isUpperCaseText("Recommended Action: Review and provide initial feedback")).toBe(false);
    expect(isUpperCaseText("CONFERENCE WITH REAL PROPERTY NEGOTIATORS pursuant to Government")).toBe(false);
  });

  it("knows text that ends a sentence, a bracket or a run-in label from text that runs on", () => {
    expect(["THREE MINUTES PER SPEAKER.", "Pledge (Administration)", "Recommended Action:", "Why?", "Yes!", "first;"].map(isClosedText)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(["COMMENTS ARE LIMITED TO", "SDP-", "CONSENT CALENDAR"].map(isClosedText)).toEqual([false, false, false]);
  });
});

describe("isAgendaHeadingLine", () => {
  it("accepts a heading line, and a heading set beside its value in a column of its own", () => {
    expect(isAgendaHeadingLine(textLine(100, 41, "CONSENT CALENDAR"))).toBe(true);
    const invocation = agendaLine({
      y: 184,
      segments: [
        { left: 43, text: "INVOCATION" },
        { left: 262, text: "Pastor Sam Brooks" },
      ],
    });
    expect([invocation.text, isAgendaHeading(invocation.text), isAgendaHeadingLine(invocation)]).toEqual([
      "INVOCATION Pastor Sam Brooks",
      false,
      true,
    ]);
  });

  it("accepts a labelled heading beside its value, and a procedural label run in to its value", () => {
    const beside = agendaLine({
      y: 533,
      segments: [
        { left: 72, text: "INVOCATION:" },
        { left: 252, text: "Pastor Jordan Reed, Example Community Center" },
      ],
    });
    const runIn = textLine(193, 72, "INVOCATION: Pastor Alex Morgan of Example Community Church");
    expect([beside, runIn].map(isAgendaHeadingLine)).toEqual([true, true]);
  });

  it("refuses a line a file's link covers, and reads one a recording's player bookmarks as a heading", () => {

    const fileName = {
      ...textLine(100, 72, "MARCH 15, 2022 REGULAR CITY COUNCIL MEETING AGENDA.PDF"),
      links: ["https://www.san-clemente.org/AgendaCenter/ViewFile/Agenda/_03152022-2875"],
    };
    const bookmarked = {
      ...textLine(414, 81, "CALL TO ORDER - MAYOR PULIDO"),
      links: ["https://santaana.granicus.com/MediaPlayer.php?view_id=&clip_id=3051&meta_id=130321"],
    };
    expect([fileName, bookmarked].map(isAgendaHeadingLine)).toEqual([false, true]);
  });

  it("refuses a run-in label that is no procedural entry, a justified sentence and a sentence-case line", () => {
    const preamble = textLine(
      700,
      70,
      "CONSENT CALENDAR: All matters listed under the Consent Calendar are considered by",
    );
    const justified = agendaLine({
      y: 401,
      segments: [
        { left: 72, text: "NOTICE" },
        { left: 139, text: "IS" },
        { left: 166, text: "HEREBY" },
        { left: 239, text: "GIVEN" },
        { left: 297, text: "that the Regular meeting" },
      ],
    });
    const sentence = agendaLine({
      y: 578,
      segments: [
        { left: 108, text: "Agency Designated Representatives:" },
        { left: 324, text: "Conal McNamara, City Manager" },
      ],
    });
    expect([preamble, justified, sentence].map(isAgendaHeadingLine)).toEqual([false, false, false]);
  });
});

describe("opensSession", () => {
  it("knows a session's opening heading", () => {
    expect(
      ["REGULAR MEETING 6:30 P.M.:", "REGULAR MEETING & REGULAR JOINT MEETING 6:30 P.M.:", "SPECIAL MEETING", "CALL TO ORDER: Council Chamber"].map(
        (text) => opensSession(textLine(100, 72, text)),
      ),
    ).toEqual([true, true, true, true]);
  });

  it("knows a heading that opens no session, and a sentence that names one", () => {
    expect(
      ["LAGUNA NIGUEL CITY COUNCIL", "AFFIDAVIT OF POSTING", "The regular meeting will be held at City Hall"].map((text) =>
        opensSession(textLine(100, 72, text)),
      ),
    ).toEqual([false, false, false]);
  });
});
