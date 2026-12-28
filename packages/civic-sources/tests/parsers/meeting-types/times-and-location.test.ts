import { describe, expect, it } from "vitest";

import { ValidationError } from "@councilalerts/shared";
import {
  normalizeMeetingLocation,
  parseWallClockTime,
  requireNullableNonBlankText,
  requireNullableWallClockTime,
  requireWallClockTime,
} from "../../../src/parsers/meeting-types/dates.js";

describe("wall-clock time and location helpers", () => {
  it("validates 24-hour HH:MM times and nullable non-blank text", () => {
    expect(requireWallClockTime("00:00", "t")).toBe("00:00");
    expect(requireWallClockTime("23:59", "t")).toBe("23:59");
    expect(requireNullableWallClockTime(null, "t")).toBeNull();
    expect(requireNullableWallClockTime("17:30", "t")).toBe("17:30");
    expect(() => requireWallClockTime("9:00", "t")).toThrow(/t must be a 24-hour HH:MM time/);
    expect(() => requireNullableWallClockTime(undefined, "t")).toThrow(/t must be a string/);
    expect(requireNullableNonBlankText(null, "loc")).toBeNull();
    expect(requireNullableNonBlankText("Council Chambers", "loc")).toBe("Council Chambers");
    expect(() => requireNullableNonBlankText("", "loc")).toThrow(/loc must be null or non-blank text/);
    expect(() => requireNullableNonBlankText(42, "loc")).toThrow(/loc must be a string/);
  });

  it("normalizes CRLF and outer whitespace on meeting locations", () => {
    expect(normalizeMeetingLocation(null)).toBeNull();
    expect(normalizeMeetingLocation("  \r\n  ")).toBeNull();
    expect(normalizeMeetingLocation("  City Council Chambers\r\n77 Fair Drive  ")).toBe(
      "City Council Chambers\n77 Fair Drive",
    );
  });

  it("parses 12-hour and 24-hour display clock strings into canonical HH:MM and refuses unrecognized non-blank text", () => {
    expect(parseWallClockTime(null, "Event.EventTime")).toBeNull();
    expect(parseWallClockTime("", "Event.EventTime")).toBeNull();
    expect(parseWallClockTime("   ", "Event.EventTime")).toBeNull();
    expect(parseWallClockTime("5:30 PM", "Event.EventTime")).toBe("17:30");
    expect(parseWallClockTime("12:00 PM", "Event.EventTime")).toBe("12:00");
    expect(parseWallClockTime("12:15 AM", "Event.EventTime")).toBe("00:15");
    expect(parseWallClockTime("8:05 a.m.", "Event.EventTime")).toBe("08:05");
    expect(parseWallClockTime("17:00", "Event.EventTime")).toBe("17:00");
    expect(parseWallClockTime("8:30:00", "Event.EventTime")).toBe("08:30");
    for (const bad of ["0:30 AM", "13:00 PM", "5:60 PM", "24:00", "12:60", "6 PM", "TBD"]) {
      expect(() => parseWallClockTime(bad, "Event.EventTime")).toThrowError(ValidationError);
      expect(() => parseWallClockTime(bad, "Event.EventTime")).toThrowError(
        `Event.EventTime: unrecognized wall-clock time ${JSON.stringify(bad)}`,
      );
    }
  });
});
