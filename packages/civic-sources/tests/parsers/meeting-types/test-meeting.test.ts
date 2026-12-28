import { describe, expect, it } from "vitest";
import {
  TEST_MEETING_NAME_PATTERN,
  isTestMeeting,
} from "../../../src/parsers/meeting-types/test-meeting.js";
import { isTestMeeting as isTestMeetingFromRoot } from "../../../src/index.js";

describe("isTestMeeting", () => {
  it("matches every test meeting name and comment observed on production, including former two-rule disagreements", () => {
    const observed: readonly string[] = [
      "TEST",
      "Test JJ",
      "test meeting",
      "TEST MEETING - NOT VALID",
      "TEST - IRVINE AQUATICS ADVISORY COMMITTEE REGULAR MEETING",
      "TEST COMMUNITY & LIBRARY SERVICES COMMISSION REGULAR MEETING",
      "IRVINE CHILD CARE PROJECT REGULAR MEETING (TEST)",
      "CCO - Test Meeting",
      "PC - Test Meeting",
      "CITY COUNCIL/GREAT PARK MEETING - TEST ONLY",
      "Test for Granicus",
      "REGULAR MEETING (Test)",

      "12/8/2026 Testing",
      "2026-12-08 Testing",
      "City Council Testing",
      "Special City Council Meeting - Testing Only",

      "Granicus Testing",
      "FOR TESTING PURPOSES",

      "City Council/Public Financing Authority on 2026-05-14 2:00 PM - STAFF TRAINING",
      "Staff Training",
    ];
    for (const name of observed) {
      expect(isTestMeeting(name)).toBe(true);
    }
  });

  it("keeps real meetings whose names hold the letters inside a longer word, name public training, or discuss testing a subject", () => {
    const real: readonly string[] = [
      "CITY COUNCIL REGULAR MEETING",
      "Special Meeting",
      "Public Hearing on the Protest of Assessment District 21-1",
      "Arts Contest Awards Ceremony",
      "Contest Winners Recognition",
      "Attestation Committee",
      "Public testimony on the budget",
      "Planning Commission Ethics Training",
      "Staff Report Training Workshop",

      "Special Meeting on Water Testing",
      "City Council Water Testing Workshop",
      "Drug Testing Policy Hearing",
      "Backflow Testing Program",
      "Soil Testing Results Study Session",
      "",
    ];
    for (const name of real) {
      expect(isTestMeeting(name)).toBe(false);
    }
  });

  it("is the one pattern, exported beside the predicate and from the package root", () => {
    expect(TEST_MEETING_NAME_PATTERN.source).toBe(
      "\\btest\\b|\\bstaff training\\b|\\bfor testing(?:\\s+purposes)?\\b",
    );
    expect(TEST_MEETING_NAME_PATTERN.flags).toBe("i");
    expect(isTestMeetingFromRoot).toBe(isTestMeeting);
  });
});
