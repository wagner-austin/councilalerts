import { describe, expect, it } from "vitest";

import { placeNodes } from "../../../src/parsers/agenda-pdf/packet-shape.js";
import { mark } from "./_outline.js";

describe("placeNodes", () => {
  it("opens each bookmark of a binder at its first child's page, as one file with no children", () => {
    const nodes = placeNodes([
      mark("PD HIRING INCENTIVE.pdf", null, [mark("CITY OF FOUNTAIN VALLEY", 13, [mark("COUNCIL ACTION REQUEST", 13)])]),
      mark("City Council Policy Manual 01.23.24_Redlines.pdf", null, [mark("ADMINISTRATION", null, [mark("CITY COUNCIL COMPENSATION", 25)])]),
      mark("9-3-2024 - Draft Agenda.pdf", null, [mark("CITY COUNCIL/ SUCCESSOR", null)]),
    ]);

    expect(nodes.map((node) => [node.title, node.pageNumber, node.depth, node.index, node.children])).toEqual([
      ["PD HIRING INCENTIVE.pdf", 13, 0, 0, []],
      ["City Council Policy Manual 01.23.24_Redlines.pdf", 25, 0, 1, []],
    ]);
  });

  it("reads a binder file's headings as its own, not as documents", () => {

    const nodes = placeNodes([
      mark("6.0 - AR Consent Calendar Summary 01-15-20.pdf", null, [mark("City of Laguna Woods", 9), mark("Agenda Report", 9)]),
      mark("6.1 - 12-18-2019 LW Minutes.pdf", null, [
        mark("REGULAR MEETING", 15),
        mark("24264 El Toro Road", 15),
        mark("XII. ADJOURNMENT", 21),
      ]),
    ]);

    expect(nodes.map((node) => [node.title, node.pageNumber])).toEqual([
      ["6.0 - AR Consent Calendar Summary 01-15-20.pdf", 9],
      ["6.1 - 12-18-2019 LW Minutes.pdf", 15],
    ]);
  });

  it("skips a bookmark at no page with its children when another top-level bookmark opens a page", () => {

    const nodes = placeNodes([
      mark("6.0 - AR Consent Calendar Summary 05-17-23", 27),
      mark("6.0 - AR Consent Calendar Summary 05-17-23.pdf", null, [mark("XII. ADJOURNMENT", 30)]),
      mark("6.1 - 05-03-23 LW Minutes", 33),
    ]);

    expect(nodes.map((node) => [node.title, node.pageNumber])).toEqual([
      ["6.0 - AR Consent Calendar Summary 05-17-23", 27],
      ["6.1 - 05-03-23 LW Minutes", 33],
    ]);
  });
});
