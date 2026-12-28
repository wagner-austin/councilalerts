import { describe, expect, it } from "vitest";

import {
  isTabbedTitle,
  titleParts,
  titleText,
} from "../../../src/parsers/agenda-pdf/title-parts.js";

describe("isTabbedTitle", () => {
  it("reads two segments a tab's width apart as a title and its note", () => {
    const parts = [
      { left: 90, right: 204, text: "Approval of Minutes" },
      { left: 480, right: 552, text: "(City Clerk)" },
    ];
    expect(isTabbedTitle(parts, 12)).toBe(true);
  });

  it("reads two segments a stretched word space apart as one title", () => {

    const parts = [
      { left: 143.9, right: 287.1, text: "Adoption of a Resolution" },
      { left: 295.6, right: 487, text: "to adopt a Vehicle Miles Traveled" },
    ];
    expect(isTabbedTitle(parts, 13.8)).toBe(false);
    expect(isTabbedTitle(parts, 8)).toBe(true);
  });

  it("reads a run-in label, one segment and a justified line of several as no tab stop", () => {
    const warrants = [
      { left: 72, right: 140, text: "WARRANTS:" },
      { left: 180, right: 540, text: "APPROVE NOS. 11008 THROUGH 11243" },
    ];
    expect(isTabbedTitle(warrants, 12)).toBe(false);
    expect(isTabbedTitle([{ left: 72, right: 300, text: "Approval of Minutes" }], 12)).toBe(false);
    const justified = [
      { left: 108, right: 210, text: "CONFERENCE" },
      { left: 240, right: 280, text: "WITH" },
      { left: 310, right: 360, text: "REAL" },
    ];
    expect(isTabbedTitle(justified, 12)).toBe(false);
  });

  it("reads a list's enumerator a tab before the title's words as no tab stop, as Fountain Valley's 2020-12-15 item 7", () => {
    const listed = (enumerator: string): readonly { left: number; right: number; text: string }[] => [
      { left: 86, right: 95, text: enumerator },
      { left: 122, right: 540, text: "Waive the Bidding Requirements Pursuant to FVMC 2.36.070 and Authorize Staff" },
    ];
    expect([isTabbedTitle(listed("1)"), 14), isTabbedTitle(listed("(2)"), 14), isTabbedTitle(listed("a)"), 14)]).toEqual([
      false,
      false,
      false,
    ]);

    expect([isTabbedTitle(listed("100)x"), 14), isTabbedTitle(listed("A)"), 14)]).toEqual([true, true]);
  });
});

describe("titleParts and titleText", () => {
  it("takes the text after the label at its segment's edges, then every later segment, the empty ones dropped", () => {
    const label = { left: 72, right: 204, text: "A. Approval of Minutes" };
    const note = { left: 480, right: 552, text: "(City Clerk)" };
    const parts = titleParts(label, "Approval of Minutes", [{ left: 400, right: 400, text: "" }, note]);
    expect(parts).toEqual([{ left: 72, right: 204, text: "Approval of Minutes" }, note]);
    expect(titleText(parts)).toBe("Approval of Minutes (City Clerk)");

    expect(titleParts({ left: 107, right: 129, text: "4.a." }, undefined, [note])).toEqual([note]);
  });
});
