import { describe, expect, it } from "vitest";

import { AgendaLabelKind, readAgendaLabel } from "../../../src/parsers/agenda-pdf/labels.js";
import {
  letterLabelFromRoman,
  numberLabelFromMisreadFive,
} from "../../../src/parsers/agenda-pdf/label-readings.js";
import { textLine } from "./_lines.js";

describe("letterLabelFromRoman", () => {
  it("reads a single-letter roman label as the letter, keeping its place on the line", () => {
    const roman = readAgendaLabel(textLine(100, 72, "I. CALL TO ORDER"));
    expect(roman?.kind).toBe(AgendaLabelKind.Roman);
    if (roman === null) throw new Error("the roman label did not read");
    const letter = letterLabelFromRoman(roman);
    expect([letter.kind, letter.value, letter.printed, letter.rest, letter.left]).toEqual([
      AgendaLabelKind.Letter,
      9,
      "I.",
      "CALL TO ORDER",
      72,
    ]);
  });

  it("refuses a roman label of more than one letter and a label of another kind", () => {
    const two = readAgendaLabel(textLine(100, 72, "II. ROLL CALL"));
    const dotted = readAgendaLabel(textLine(100, 72, "2. ROLL CALL"));
    if (two === null || dotted === null) throw new Error("a label did not read");
    expect(() => letterLabelFromRoman(two)).toThrow("AGENDA_LABEL_NOT_SINGLE_ROMAN: II.");
    expect(() => letterLabelFromRoman(dotted)).toThrow("AGENDA_LABEL_NOT_SINGLE_ROMAN: 2.");
  });
});

describe("numberLabelFromMisreadFive", () => {
  it("reads S. as the number 5., keeping its place on the line", () => {
    const misread = readAgendaLabel(textLine(100, 72, "S. PLANNING AGENCY"));
    if (misread === null) throw new Error("the letter label did not read");
    const five = numberLabelFromMisreadFive(misread);
    expect([five.kind, five.family, five.value, five.path, five.printed, five.rest, five.left]).toEqual([
      AgendaLabelKind.Number,
      "number",
      5,
      [5],
      "5.",
      "PLANNING AGENCY",
      72,
    ]);
  });

  it("refuses any label other than S.", () => {
    const letter = readAgendaLabel(textLine(100, 72, "R. ROLL CALL"));
    const number = readAgendaLabel(textLine(100, 72, "5. PLANNING AGENCY"));
    if (letter === null || number === null) throw new Error("a label did not read");
    expect(() => numberLabelFromMisreadFive(letter)).toThrow("AGENDA_LABEL_NOT_MISREAD_FIVE: R.");
    expect(() => numberLabelFromMisreadFive(number)).toThrow("AGENDA_LABEL_NOT_MISREAD_FIVE: 5.");
  });
});
