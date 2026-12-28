import {
  describe,
  expect,
  it,
} from "vitest";
import {
  AttachmentKind,
  NOTICE_POSTING_NAME_PATTERN,
  PROCEDURAL_NOTICE_NAME_PATTERN,
  isNoticePosting,
  isProceduralNotice,
  isProceduralNoticeMeeting,
} from "../../../src/parsers/meeting-types/attachment-kind.js";

describe("AttachmentKind", () => {
  it("registers the ten supported attachment kinds in source order", () => {
    expect(Object.values(AttachmentKind)).toEqual([
      "staff_report",
      "resolution",
      "correspondence",
      "presentation",
      "spreadsheet",
      "document",
      "image",
      "audio",
      "video",
      "other",
    ]);
  });
});

describe("PROCEDURAL_NOTICE_NAME_PATTERN", () => {
  it("matches every documented procedural-notice prefix (case-insensitive)", () => {
    const cases: readonly string[] = [
      "NOTICE OF ADJOURNMENT",
      "Notice of Adjournment",
      "notice of adjournment - October 28",
      "ORDER OF ADJOURNMENT",
      "Order of Adjournment - Regular City Council Meeting Scheduled for February 6, 2024",
      "NOTICE OF CANCELLATION",
      "Notice of Cancellation - council recess",
      "NOTICE OF CONTINUANCE",
      "NOTICE OF RESCHEDULE",
      "AMENDMENT TO AGENDA",
      "Amendment to the November 5 agenda",
      "ADDENDUM TO AGENDA PACKET",
      "REVISED AGENDA",
      "Revised Agenda — November 12",
    ];
    for (const name of cases) {
      expect(PROCEDURAL_NOTICE_NAME_PATTERN.test(name)).toBe(true);
    }
  });

  it("does not match real meeting names", () => {
    const cases: readonly string[] = [
      "City Council Regular Meeting",
      "REGULAR CITY COUNCIL MEETING",
      "City Council Special Meeting",
      "Closed Session Conference",
      "Planning Commission - November 5",
      "Joint Council and Great Park Board Meeting",
      "",
    ];
    for (const name of cases) {
      expect(PROCEDURAL_NOTICE_NAME_PATTERN.test(name)).toBe(false);
    }
  });

  it("does NOT match procedural keywords mid-string (anchored at start)", () => {
    expect(
      PROCEDURAL_NOTICE_NAME_PATTERN.test("City Council - amendment to bylaws"),
    ).toBe(false);
    expect(
      PROCEDURAL_NOTICE_NAME_PATTERN.test(
        "Public Hearing on Notice of Adjournment for 2024 budget",
      ),
    ).toBe(false);
  });
});

describe("isProceduralNotice", () => {
  it("returns true for procedural-notice names", () => {
    expect(isProceduralNotice("NOTICE OF ADJOURNMENT - October 28")).toBe(true);
    expect(isProceduralNotice("Amendment to Agenda")).toBe(true);
    expect(isProceduralNotice("Addendum to Packet")).toBe(true);
    expect(isProceduralNotice("Revised Agenda")).toBe(true);
  });

  it("returns false for real meeting names", () => {
    expect(isProceduralNotice("City Council Regular Meeting")).toBe(false);
    expect(isProceduralNotice("Closed Session")).toBe(false);
    expect(isProceduralNotice("Special Meeting")).toBe(false);
  });

  it("trims leading and trailing whitespace before matching", () => {
    expect(isProceduralNotice("  NOTICE OF CANCELLATION  ")).toBe(true);
    expect(isProceduralNotice("\tAmendment to budget\n")).toBe(true);
    expect(isProceduralNotice("   ")).toBe(false);
    expect(isProceduralNotice("")).toBe(false);
  });
});

describe("isNoticePosting", () => {
  it("matches the notice postings Irvine's council view lists (2026-10-08)", () => {
    const cases: readonly string[] = [
      "NOTICE OF CONTINUANCE - GENERAL PLAN AMENDMENT, ZONE CHANGE, AND DEVELOPMENT AGR",
      "NOTICE OF ADJOURNMENT - JULY 22, 2025",
      "Order of Adjournment - Regular City Council Meeting Scheduled for February 6, 2024",
      "NOTICE OF CANCELLATION OF PUBLIC HEARING",
      "  notice of reschedule - council study session ",
    ];
    for (const name of cases) {
      expect(isNoticePosting(name)).toBe(true);
      expect(NOTICE_POSTING_NAME_PATTERN.test(name.trim())).toBe(true);
    }
  });

  it("leaves the agenda revisions a platform renames a real meeting with (PM-108)", () => {
    const cases: readonly string[] = [
      "REVISED AGENDA - CITY COUNCIL REGULAR MEETING",
      "AMENDMENT TO AGENDA",
      "ADDENDUM TO AGENDA PACKET",
      "SUPPLEMENTAL AGENDA - CITY COUNCIL REGULAR MEETING",
      "CITY COUNCIL SPECIAL MEETING",
      "",
    ];
    for (const name of cases) {
      expect(isNoticePosting(name)).toBe(false);
    }
  });

  it("is a subset of the procedural-notice pattern", () => {
    expect(PROCEDURAL_NOTICE_NAME_PATTERN.test("NOTICE OF CONTINUANCE - ITEM 4.2")).toBe(true);
    expect(PROCEDURAL_NOTICE_NAME_PATTERN.test("REVISED AGENDA")).toBe(true);
    expect(isNoticePosting("REVISED AGENDA")).toBe(false);
  });
});

describe("isProceduralNoticeMeeting", () => {
  it("classifies an item-less notice-named meeting as a notice", () => {
    expect(isProceduralNoticeMeeting("NOTICE OF ADJOURNMENT - MAY 28, 2024", 0)).toBe(true);
    expect(isProceduralNoticeMeeting("REVISED AGENDA", 0)).toBe(true);
  });

  it("classifies a notice-named meeting WITH items as a renamed real meeting (PM-108)", () => {

    expect(
      isProceduralNoticeMeeting("REVISED AGENDA - CITY COUNCIL REGULAR MEETING", 20),
    ).toBe(false);
    expect(isProceduralNoticeMeeting("REVISED AGENDA", 1)).toBe(false);
  });

  it("never classifies a real meeting name as a notice, items or not", () => {
    expect(isProceduralNoticeMeeting("City Council Regular Meeting", 0)).toBe(false);
    expect(isProceduralNoticeMeeting("City Council Regular Meeting", 12)).toBe(false);
  });
});
