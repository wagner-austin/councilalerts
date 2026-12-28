import { describe, expect, it } from "vitest";

import { packetOutlineItemDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import { item, mark, rows } from "./_outline.js";

function entry(title: string, text = ""): { numbers: readonly string[]; title: string; reportNames: readonly string[]; text: string } {
  return { numbers: [], title, reportNames: [], text };
}

describe("packetOutlineItemDocuments: Laguna Hills's appendix", () => {
  it("joins a document the appendix binds to an unnumbered item by its words, the appendix standing at no depth of its own", () => {

    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("Agenda Packet", 1, [
          mark("PUBLIC COMMENTS", 1),
          mark("REVIEW AND CONFIRMATION OF LOCAL EMERGENCY", 2, [
            mark("2237 : Continuing Local Emergency", 2, [
              mark("Printout: 2237 : Continuing Local Emergency", 3),
              mark("a. Proclamation No. 2020-03-18-1", 8),
            ]),
          ]),
        ]),
        mark("Appendix", 3, [mark("2237 : Continuing Local Emergency", 3, [mark("a · Proclamation No. 2020-03-18-1", 8)])]),
      ],
      11,
      2,
      [entry("PUBLIC COMMENTS"), entry("REVIEW AND CONFIRMATION OF LOCAL EMERGENCY"), entry("ADJOURNMENT")],
      [],
    );
    expect(rows(documents, 1)).toEqual({
      reports: [["2237 : Continuing Local Emergency", 3, 7]],
      exhibits: [["a · Proclamation No. 2020-03-18-1", 8, 11]],
    });
    expect(unplaced).toEqual([]);
  });

  it("joins a document by the words an unnumbered item prints under its heading", () => {

    const outline = [
      mark("Appendix", 5, [
        mark("1 · 2652 : Resolution of Commendation, Erica Pezold, Mayor", 5, [mark("1.a · Proposed Resolution", 7)]),
        mark("1.1 · 2700 : Student Liaison Report", 9),
      ]),
    ];
    const read = (text: string): ReturnType<typeof packetOutlineItemDocuments> =>
      packetOutlineItemDocuments(
        outline,
        10,
        4,
        [entry("CITY COUNCIL 'REORGANIZATION", text), item("1.1", "Laguna Hills High School Student Liaison Report")],
        [],
      );
    const held = read(
      "REMARKS OF OUTGOING MAYOR ELECTION OF MAYOR Recommendation: That the City Council nominate and elect a Mayor. " +
        "RECOGNITION OF OUTGOING MAYOR AND RESOLUTION OF COMMENDATION, ERICA PEZOLD, MAYOR",
    );
    expect(rows(held.documents, 0)).toEqual({
      reports: [["1 · 2652 : Resolution of Commendation, Erica Pezold, Mayor", 5, 6]],
      exhibits: [["1.a · Proposed Resolution", 7, 8]],
    });
    expect(held.unplaced).toEqual([]);

    const headingOnly = read("");
    expect([rows(headingOnly.documents, 0), headingOnly.leading.map((document) => document.title)]).toEqual([
      null,
      ["1 · 2652 : Resolution of Commendation, Erica Pezold, Mayor"],
    ]);
  });

  it("joins nothing by a heading's text in a packet whose bookmarks carry no item key, as Fountain Valley's 2020 packets", () => {

    const { documents } = packetOutlineItemDocuments(
      [mark("(1) Second Reading of an Ordinance Revising Chapter 14.12 of the Fountain Valley Municipal Code", 6)],
      9,
      5,
      [
        entry("PRESENTATIONS", "Second Reading of an Ordinance Revising Chapter 14.12 of the Fountain Valley Municipal Code"),
        item("5.", "Introduction and First Reading of an Ordinance Revising Chapter 14.12 of the Fountain Valley Municipal Code"),
      ],
      [],
    );
    expect([rows(documents, 0), rows(documents, 1)?.reports]).toEqual([
      null,
      [["(1) Second Reading of an Ordinance Revising Chapter 14.12 of the Fountain Valley Municipal Code", 6, 9]],
    ]);
  });
});
