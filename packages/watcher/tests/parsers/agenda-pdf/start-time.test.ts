import { describe, expect, it } from "vitest";

import {
  clockMinutes,
  opensAtClockTime,
  printedStartMinutes,
} from "../../../src/parsers/agenda-pdf/start-time.js";
import { textLine } from "./_lines.js";

describe("clockMinutes", () => {
  it("reads a Legistar EventTime and a printed reading alike", () => {
    expect(clockMinutes("5:00 PM")).toBe(17 * 60);
    expect(clockMinutes("3:00 p.m. - Special Meeting")).toBe(15 * 60);
    expect(clockMinutes("10:30am")).toBe(10 * 60 + 30);
  });

  it("reads noon as noon and midnight as midnight", () => {
    expect(clockMinutes("12:15 PM")).toBe(12 * 60 + 15);
    expect(clockMinutes("12:00 a.m.")).toBe(0);
  });

  it("reads no time from text that carries none, or a ratio with no am or pm", () => {
    expect(clockMinutes("Regular Meeting Agenda")).toBeNull();
    expect(clockMinutes("Resolution 2:1")).toBeNull();
  });
});

describe("opensAtClockTime", () => {
  it("knows a sitting's heading that opens on its clock time from a line that only mentions one", () => {
    expect(["9:00 A.M. - WORKSHOP", "5:30 P.M. PUBLIC HEARING:", "10:30am Closed Session"].map(opensAtClockTime)).toEqual([true, true, true]);
    expect(["ROLL CALL - 4:00 p.m.", "WORKSHOP", "Resolution 2:1"].map(opensAtClockTime)).toEqual([false, false, false]);
  });
});

describe("printedStartMinutes", () => {
  it("reads the first line that prints a time, not a later one", () => {
    const lines = [
      textLine(72, 72, "Regular Meeting Agenda"),
      textLine(90, 72, "5:00 p.m. - Closed Session"),
      textLine(108, 72, "6:00 p.m. - Business Meeting"),
    ];
    expect(printedStartMinutes(lines)).toBe(17 * 60);
  });

  it("reads no time from lines that print none", () => {
    expect(printedStartMinutes([textLine(72, 72, "3-7-23.PDF"), textLine(90, 72, "Meeting Materials")])).toBeNull();
    expect(printedStartMinutes([])).toBeNull();
  });
});
