import { describe, expect, it } from "vitest";

import { printedSessionHeading } from "../../../src/parsers/agenda-pdf/printed-heading.js";
import { textLine } from "./_lines.js";

describe("printedSessionHeading", () => {
  it("reads the title's session line, passing over a running head that also names the date", () => {
    const lines = [
      textLine(40, 72, "AGENDA – SPECIAL CLOSED SESSION – AUGUST 24, 2021 – PAGE 1"),
      textLine(72, 200, "AGENDA"),
      textLine(90, 200, "CITY OF COSTA MESA"),
      textLine(108, 160, "SPECIAL CITY COUNCIL   CLOSED SESSION"),
      textLine(126, 180, "TUESDAY, AUGUST 24, 2021"),
    ];
    expect(printedSessionHeading(lines)).toBe("SPECIAL CITY COUNCIL CLOSED SESSION");
  });

  it("reads nothing from opening lines that name no session, or past its window", () => {
    const plain = [textLine(72, 72, "AGENDA"), textLine(90, 72, "CITY OF COSTA MESA")];
    expect(printedSessionHeading(plain)).toBeNull();
    const late = [...Array.from({ length: 8 }, (_v, i) => textLine(72 + 18 * i, 72, `Line ${String(i)}`)), textLine(300, 72, "STUDY SESSION")];
    expect(printedSessionHeading(late)).toBeNull();
    expect(printedSessionHeading([])).toBeNull();
  });
});
