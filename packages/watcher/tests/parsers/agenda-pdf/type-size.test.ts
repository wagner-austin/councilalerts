import { describe, expect, it } from "vitest";

import { OCR_FONT } from "../../../src/parsers/agenda-pdf/ocr-pages.js";
import { typeSize } from "../../../src/parsers/agenda-pdf/type-size.js";

import { agendaLine } from "./_lines.js";

describe("typeSize", () => {
  it("takes a text layer's height as its type size, whatever its glyphs", () => {
    const line = agendaLine({ y: 100, height: 9.3, segments: [{ left: 75, text: "CLOSED SESSION:" }] });

    expect(typeSize(line.height, line)).toBe(9.3);
    expect(typeSize(12, line)).toBe(12);
  });

  it("reads an OCR'd line of capitals at its cap height and one with descenders at nearly its em, so the two measure alike", () => {
    const heading = agendaLine({ y: 348.8, height: 9.28125, firstFont: OCR_FONT, segments: [{ left: 75, text: "CLOSED SESSION:" }] });
    const opening = agendaLine({
      y: 202.6,
      height: 13.921875,
      firstFont: OCR_FONT,
      segments: [{ left: 75, text: "CALL TO ORDER: Mayor Pro Tem Kirwin called the meeting to order at 7:04 p.m." }],
    });

    expect(typeSize(heading.height, heading)).toBeCloseTo(12.89, 2);
    expect(typeSize(opening.height, opening)).toBeCloseTo(14.97, 2);
    expect(typeSize(heading.height, heading) / typeSize(opening.height, opening)).toBeGreaterThan(0.75);
    expect(heading.height / opening.height).toBeLessThan(0.75);
  });

  it("reads an OCR'd line of lower-case bodies at its x-height, with or without a descender", () => {
    const bodies = agendaLine({ y: 100, height: 5.2, firstFont: OCR_FONT, segments: [{ left: 75, text: "a case" }] });
    const descending = agendaLine({ y: 100, height: 7.3, firstFont: OCR_FONT, segments: [{ left: 75, text: "a copy" }] });

    expect(typeSize(bodies.height, bodies)).toBeCloseTo(10, 5);
    expect(typeSize(descending.height, descending)).toBeCloseTo(10, 5);
  });
});
