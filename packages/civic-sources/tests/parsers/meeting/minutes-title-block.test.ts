import { describe, expect, it } from "vitest";
import { assessMinutesContent, MinutesContentReason } from "../../../src/parsers/meeting/minutes-content.js";
import type { MinutesContentAssessment } from "../../../src/parsers/meeting/minutes-content.js";
import { minutesTitleBlockDates } from "../../../src/parsers/meeting/minutes-title-block.js";

const TITLE = "Minutes for the City Council Regular Meeting\n1 Civic Center Circle, Brea, California 92821\n";
const ROLL = "\nRoll Call: (The following members were in attendance)\nChristine Marick, Mayor";
const PROCEEDINGS = "CALL TO ORDER\nMayor Marick called the meeting to order at 7:00 p.m.\n";

function block(date = "February 6, 2024, 7:01 PM - February 6, 2024, 7:26 PM"): string {
  return TITLE + date + ROLL;
}

function assess(content: string, date = "2024-02-06"): MinutesContentAssessment {
  return assessMinutesContent([{ pageNumber: 1, content }], 1, date);
}

describe("printed minutes title blocks", () => {
  it("reads one date from the scheduled range, a weekday date, and a named Roll Call line", () => {
    expect(minutesTitleBlockDates(block())).toEqual(["2024-02-06"]);
    expect(minutesTitleBlockDates(block("Friday, February 23, 2024"))).toEqual(["2024-02-23"]);
    expect(minutesTitleBlockDates(block().replaceAll("\n", "\r\n"))).toEqual(["2024-02-06"]);
    expect(minutesTitleBlockDates(`${TITLE}December 19, 2023\nRoll Call: Marick, Stewart, Hupp, Simonoff, Vargas`)).toEqual([
      "2023-12-19",
    ]);
  });

  it("requires the complete structural block and a calendar date line", () => {
    for (const text of [
      "Approve minutes for the City Council Regular Meeting on February 6, 2024.",
      TITLE + "February 6, 2024",
      block("Approved February 6, 2024"),
      block("February 30, 2024"),
      block("February 6, 3024"),
    ]) expect(minutesTitleBlockDates(text)).toEqual([]);
  });

  it("requires proceedings and does not invent another requested date", () => {
    expect(assess(PROCEEDINGS + block())).toEqual({ reason: MinutesContentReason.Verified, dates: ["2024-02-06"], firstPage: 1 });
    expect(assess(block())).toEqual({ reason: MinutesContentReason.Review, dates: ["2024-02-06"], firstPage: null });
    expect(assess(PROCEEDINGS + block(), "2024-02-20")).toEqual({ reason: MinutesContentReason.WrongDate, dates: ["2024-02-06"], firstPage: null });
  });

  it("rejects conflicting printed title blocks and leading dates", () => {
    const conflicting = [
      PROCEEDINGS + block() + "\n" + block("February 20, 2024"),
      "MINUTES\nFebruary 20, 2024\n" + PROCEEDINGS + block(),
      PROCEEDINGS + block("February 6, 2024 - February 20, 2024"),
    ];
    for (const content of conflicting) {
      const result = assess(content);
      expect(result.reason).toBe(MinutesContentReason.Review);
      expect(result.firstPage).toBeNull();
      expect([...result.dates].sort()).toEqual(["2024-02-06", "2024-02-20"]);
    }
    expect(assess("MINUTES\nFebruary 6, 2024\n" + PROCEEDINGS + block()).reason).toBe(MinutesContentReason.Verified);
  });

  it("does not turn an enclosing agenda or cancellation into minutes", () => {
    expect(assess("AGENDA\n" + PROCEEDINGS + block()).reason).toBe(MinutesContentReason.Agenda);
    expect(assess("NOTICE OF CANCELLATION\n" + PROCEEDINGS + block()).reason).toBe(MinutesContentReason.Notice);
  });

  it("does not use a later page's referenced title to date earlier proceedings", () => {
    expect(assessMinutesContent([
      { pageNumber: 1, content: PROCEEDINGS },
      { pageNumber: 2, content: "The next meeting was discussed.\n" + block() },
    ], 2, "2024-02-06")).toEqual({ reason: MinutesContentReason.Review, dates: ["2024-02-06"], firstPage: null });
  });

  it("retains the incomplete-page gate before recognizing any title", () => {
    expect(assessMinutesContent([{ pageNumber: 1, content: PROCEEDINGS + block() }], 2, "2024-02-06").reason).toBe(MinutesContentReason.Incomplete);
  });
});
