import { describe, expect, it } from "vitest";
import { extractMeetingDateFromTitle } from "../../src/parsers/youtube-channel.js";

describe("YouTube meeting dates with recording descriptions", () => {
  it.each([

    ["jYtQ1ZGHZiI", "City Council Meeting April 21, 2026 (Full Meeting)", "2026-04-21"],
    ["YGMCMzR5PWc", "City Council Meeting - April 21, 2026 (Part Two)", "2026-04-21"],
    ["aP2-gT-7oGE", "City Council Meeting August 19, 2025 (Complete Meeting)", "2025-08-19"],
    ["hg1mrSqznPU", "City Council Meeting - August 19, 2025 Part Two", "2025-08-19"],
    ["E6j7eK4n3_U", "City Council Meeting June 17, 2025 | Commission and Committee Interviews", "2025-06-17"],
    ["knper7-0nV4", "City Council Meeting June 3, 2025 - Complete Meeting", "2025-06-03"],
    ["zp2JvM9ZKco", "City Council Meeting June 3, 2025 New2", "2025-06-03"],
    ["LYRA269brCk", "City Council - Regular Meeting - May 18, 2021 5:00pm 2nd Half With Errors", "2021-05-18"],
  ])("retains the printed date for recording %s", (_id, title, expected) => {
    expect(extractMeetingDateFromTitle(title)).toBe(expected);
  });

  it.each([

    ["KNmJWisnuR0", "City Council Meeting September 4, 2018_", "2018-09-04"],
    ["FjER1qlCqkE", "City Council Budget Workshop May 14th ,2015", "2015-05-14"],
    ["jqH8HXvepsY", "City Council Meeting Nov. 15, 2016", "2016-11-15"],
    ["PV0ylwQedbw", "City Council Meeting 5-24-16 | Budget Workshop 2016", "2016-05-24"],
    ["Jyo20aTlEUo", "City Council 3/15/16", "2016-03-15"],
    ["-u2XvZGn4hw", "city council september 18, 2018", "2018-09-18"],
    ["u6VhUqmHgpM", "2018-10-23 City of Garden Grove City Council Meeting", "2018-10-23"],
    ["X0thp6iLV3A", "2011-11-8: City of Garden Grove City Council/Agency", "2011-11-08"],
    ["_SYoN4IipPo", "06-24-2014 Garden Grove City Council", "2014-06-24"],
    ["u77c89AZo8s", "City Council Meeting - December 6", ""],
    ["YrNnWJGmr4w", "City Council 2015 FY Budget Video", ""],
  ])("reads the date channel video %s prints", (_id, title, expected) => {
    expect(extractMeetingDateFromTitle(title)).toBe(expected);
  });

  it("refuses conflicting printed dates instead of choosing a prefix or the last date", () => {
    expect([
      extractMeetingDateFromTitle("City Council January 8, 2025 continued January 9, 2025"),
      extractMeetingDateFromTitle("2025-01-08: City Council replay from January 9, 2025"),
      extractMeetingDateFromTitle("01-08-2025: City Council replay from January 9, 2025"),
    ]).toEqual(["", "", ""]);
  });

  it("preserves one unambiguous date across generated descriptions and repeated date labels", () => {

    for (const prefix of ["", "2024-02-29: ", "02-29-2024: "]) {
      for (const suffix of [" (Full Meeting)", " Part 2", " | Interviews", " - February 29, 2024 replay"]) {
        expect(extractMeetingDateFromTitle(`${prefix}Council February 29, 2024${suffix}`)).toBe("2024-02-29");
      }
    }
    expect(extractMeetingDateFromTitle("Council Nonesuch 29, 2024 replay")).toBe("");
    expect(extractMeetingDateFromTitle("Council meeting replay")).toBe("");
  });
});
