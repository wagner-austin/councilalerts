import { describe, expect, it } from "vitest";
import {
  MinutesContentReason,
  assessMinutesContent,
  assessMinutesContentWithSittings,
} from "../../../src/parsers/meeting/minutes-content.js";

describe("assessMinutesContent (synthetic)", () => {
  it("verifies approved council minutes matching the meeting date with recorded proceedings", () => {
    const pages = [
      {
        pageNumber: 1,
        content: [
          "CITY COUNCIL REGULAR MEETING MINUTES",
          "May 12, 2026",
          "CALL TO ORDER",
          "The regular meeting of the City Council was called to order at 6:00 p.m. on May 12, 2026.",
          "MOTION BY COUNCILMEMBER SMITH, SECOND BY COUNCILMEMBER LEE, CARRIED 5-0.",
          "Mayor Garcia adjourned the meeting at 7:45 p.m.",
        ].join("\n"),
      },
    ];
    const result = assessMinutesContentWithSittings(pages, 1, "2026-05-12");
    expect(result.reason).toBe(MinutesContentReason.Verified);
    expect(result.dates).toContain("2026-05-12");
    expect(result.firstPage).toBe(1);
  });

  it("refuses minutes recorded for a different meeting date", () => {
    const pages = [
      {
        pageNumber: 1,
        content: [
          "CITY COUNCIL REGULAR MEETING MINUTES",
          "April 28, 2026",
          "The regular meeting of the City Council was called to order at 6:00 p.m.",
          "Motion carried 5-0.",
        ].join("\n"),
      },
    ];
    const result = assessMinutesContent(pages, 1, "2026-05-12");
    expect(result.reason).toBe(MinutesContentReason.WrongDate);
  });

  it("refuses an agenda mistakenly filed as minutes", () => {
    const pages = [
      {
        pageNumber: 1,
        content: [
          "AGENDA",
          "CITY COUNCIL REGULAR MEETING",
          "May 12, 2026",
          "1. Call to Order",
          "2. Public Comment",
          "3. Budget Hearing",
        ].join("\n"),
      },
    ];
    const result = assessMinutesContent(pages, 1, "2026-05-12");
    expect(result.reason).toBe(MinutesContentReason.Agenda);
  });

  it("refuses a cancellation notice filed as minutes", () => {
    const pages = [
      {
        pageNumber: 1,
        content: [
          "NOTICE OF CANCELLATION",
          "The City Council regular meeting of May 12, 2026 has been cancelled.",
        ].join("\n"),
      },
    ];
    const result = assessMinutesContent(pages, 1, "2026-05-12");
    expect(result.reason).toBe(MinutesContentReason.Notice);
  });

  it("refuses an unofficial summary document", () => {
    const pages = [
      {
        pageNumber: 1,
        content: [
          "CITY COUNCIL MEETING SUMMARY",
          "May 12, 2026",
          "This summary is for informational purposes only and is not a record of official action.",
        ].join("\n"),
      },
    ];
    const result = assessMinutesContent(pages, 1, "2026-05-12");
    expect(result.reason).toBe(MinutesContentReason.Summary);
  });

  it("refuses a portal error or website shell page", () => {
    const pages = [
      {
        pageNumber: 1,
        content: "Error Cookies are not enabled in your browser.",
      },
    ];
    const result = assessMinutesContent(pages, 1, "2026-05-12");
    expect(result.reason).toBe(MinutesContentReason.Website);
  });

  it("refuses incomplete page extraction", () => {
    const pages = [
      {
        pageNumber: 1,
        content: "CITY COUNCIL MINUTES\nMay 12, 2026\nCalled to order at 6:00 p.m.",
      },
    ];
    const result = assessMinutesContent(pages, 3, "2026-05-12");
    expect(result.reason).toBe(MinutesContentReason.Incomplete);
  });
});
