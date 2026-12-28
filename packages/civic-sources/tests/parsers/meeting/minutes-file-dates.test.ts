import { describe, expect, it } from "vitest";

import { MeetingType } from "../../../src/parsers/meeting/meeting-type.js";
import {
  datesNamingSession,
  extractCompactShortDates,
  extractDatesBefore,
  extractDatesWithTitleYear,
  extractIsoDates,
  extractMinutesCodeDates,
  textAfterDate,
} from "../../../src/parsers/meeting/minutes-file-dates.js";

describe("extractIsoDates", () => {
  it.each([
    ["12-17-2025 Board of Directors Meeting Minutes", ["2025-12-17"]], // OCSD
    ["1. 03-03-2026 Draft Minutes", ["2026-03-03"]], // Costa Mesa
    ["2026-03-03 rm DRAFT", ["2026-03-03"]], // Huntington Beach
    ["Att #2 2026-04-28 sm DRAFT", ["2026-04-28"]], // Huntington Beach
    ["4.20.26 SC - 2 Emails", ["2026-04-20"]], // Huntington Beach
    ["Att #1 11192024 rm DRAFT", ["2024-11-19"]], // Huntington Beach, before 2025
    ["April 14, 2026, Regular Meeting minutes", ["2026-04-14"]], // City of Orange
    ["3-17-26 Minutes.pdf", ["2026-03-17"]], // San Clemente
    ["March 3, 2026 Draft Minutes.pdf", ["2026-03-03"]], // San Clemente
    ["03-11-2026_RegMtg-Min", ["2026-03-11"]], // Westminster
    ["Attachment 2 - Special Meeting/Study Session 10/15/2025 AMENDED", ["2025-10-15"]], // Westminster
    ["050526 CLK Minutes April 21, 2026", ["2026-04-21"]], // Fullerton
    ["Minutes for the March 10, 2026, City Council Meeting", ["2026-03-10"]], // Newport Beach title
    ["Sept. 3 2026 minutes", ["2026-09-03"]],
    ["Minutes of the Regular City Council Meeting on April 16th, 2024", ["2024-04-16"]],
    ["August 18,2020 City Council Regular Meeting Minutes Approval", ["2020-08-18"]],
    ["111621 CLK Minutes November 2,2021", ["2021-11-02"]],
    ["B. Minutes - Regular Meeting 10282024", ["2024-10-28"]], // Seal Beach
    ["A. Minutes - Closed Session, November 12, 2024", ["2024-11-12"]], // Seal Beach
    ["Approval of the May 13, 2024, City Council Minutes", ["2024-05-13"]], // Seal Beach item
    ["10A. MINUTES FROM THE REGULAR MEETING OF FEBRUARY 18, 2020 – Clerk of the Council Office", ["2020-02-18"]], // Santa Ana item
    ["10B. MINUTES FROM THE REGULAR MEETING OF DECEMBER 3, 2019 {Strategic Plan No. 5, 1} – Clerk of the Council Office", ["2019-12-03"]], // Santa Ana item
    ["Fountain Valley Council Meeting  9-15--2026", ["2026-09-15"]], // Fountain Valley @CityofFV stream title
    ["Fountain Valley Study Session 9-15--2026", ["2026-09-15"]], // Fountain Valley @CityofFV stream title
  ])("reads %j as %j", (name, dates) => {
    expect(extractIsoDates(name)).toEqual(dates);
  });

  it("returns no date for an undated name", () => {
    expect(extractIsoDates("Minutes")).toEqual([]);
    expect(extractIsoDates("Staff Report")).toEqual([]);
    expect(extractIsoDates("Draft Regular Minutes")).toEqual([]);
  });

  it("reads each distinct date once, in the order the formats are tried", () => {
    expect(extractIsoDates("2026-04-28 minutes of April 28, 2026 and 5-12-26")).toEqual(["2026-04-28", "2026-05-12"]);
  });

  it("refuses parts that name no calendar day", () => {
    expect(extractIsoDates("02-30-2026 Minutes")).toEqual([]);
    expect(extractIsoDates("02-30--2026 Minutes")).toEqual([]);
    expect(extractIsoDates("13-01-2026 Minutes")).toEqual([]);
    expect(extractIsoDates("0026-01-05 Minutes")).toEqual([]);

    expect(extractIsoDates("20241119 Minutes")).toEqual([]);
    expect(extractIsoDates("050526 CLK Minutes")).toEqual([]);
  });

  it("never reads an ISO date's digits as a month-day-year", () => {
    expect(extractIsoDates("2026-04-21")).toEqual(["2026-04-21"]);
  });

  it("reads no date from a month and day with no year (Cypress 2025-10-13 and 2026-05-26)", () => {
    expect(extractIsoDates("Sept. 22")).toEqual([]);
    expect(extractIsoDates("Minutes Sept 8")).toEqual([]);
    expect(extractIsoDates("March 24 - Special")).toEqual([]);
  });
});

describe("explicit named years cannot become inferred years", () => {
  it.each([
    ["January 1st, 2020", "2020-01-01"],
    ["January 2nd,2020", "2020-01-02"],
    ["January 3rd 2020", "2020-01-03"],
    ["January 4th , 2020", "2020-01-04"],
    ["January 21ST, 2020", "2020-01-21"],
    ["January 22nd,\n2020", "2020-01-22"],
    ["January 23rd\t2020", "2020-01-23"],
    ["January 31st,2020", "2020-01-31"],
    ["February 29th,2020", "2020-02-29"],
  ])("preserves the literal year of %s", (text, date) => {
    expect(extractIsoDates(text)).toEqual([date]);
    expect(extractDatesBefore(text, "2026-04-21")).toEqual([]);
    expect(extractDatesWithTitleYear(text, "Approve minutes April 21, 2026")).toEqual([]);
  });

  it.each(["February 30th, 2020", "February 29th, 2021", "April 31st,2020"])(
    "does not reinterpret an impossible explicit date %s using another year",
    (text) => {
      expect(extractIsoDates(text)).toEqual([]);
      expect(extractDatesBefore(text, "2024-05-21")).toEqual([]);
      expect(extractDatesWithTitleYear(text, "Approve minutes May 21, 2024")).toEqual([]);
    },
  );

  it("retains actual yearless ordinal days and filename separators", () => {
    expect(extractDatesBefore("December 31st and January 2nd", "2021-01-19")).toEqual(["2020-12-31", "2021-01-02"]);
    expect(extractDatesWithTitleYear("March 3rd_Regular", "Approved April 2026")).toEqual(["2026-03-03"]);
    expect(extractDatesBefore("May 7things", "2024-05-21")).toEqual([]);
  });

  it("associates each session with its explicitly dated ordinal phrase", () => {

    const title = "Minutes of the Regular City Council Meeting on April 16th, 2024, and Minutes of the Special City Council Meeting on April 29th, 2024";
    expect(datesNamingSession(title, MeetingType.Regular)).toEqual(["2024-04-16"]);
    expect(datesNamingSession(title, MeetingType.Special)).toEqual(["2024-04-29"]);
  });
});

describe("extractMinutesCodeDates", () => {

  it.each([
    ["CITY COUNCIL 6/14/2022 CITY COUNCIL MINUTES M052422.docx", ["2022-05-24"]],
    ["CITY COUNCIL 9/8/2020 CITY COUNCIL MINUTES M200825.pdf", ["2020-08-25"]],
    ["CITY COUNCIL 6/27/2023 CITY COUNCIL MINUTES M0061323.pdf", ["2023-06-13"]],
    ["CITY COUNCIL 3/10/2026 CITY COUNCIL MINUTES M022426Special.pdf", ["2026-02-24"]],

    ["City Council Regular 3/24/2026 CITY COUNCIL MINUTES M031026.pdf", ["2026-03-10", "2003-10-26"]],
  ])("reads %s as the days its code writes", (name, dates) => {
    expect(extractMinutesCodeDates(name)).toEqual(dates);
  });

  it("returns both readings that name a calendar day, month-day-year first, each once", () => {
    expect(extractMinutesCodeDates("MINUTES M101210.pdf")).toEqual(["2010-10-12", "2010-12-10"]);
    expect(extractMinutesCodeDates("MINUTES M121212.pdf")).toEqual(["2012-12-12"]);
    expect(extractMinutesCodeDates("M052422 and M052422_Special")).toEqual(["2022-05-24"]);
    expect(extractMinutesCodeDates("M052422 and M101210")).toEqual(["2022-05-24", "2010-10-12", "2010-12-10"]);
  });

  it("reads no code inside a longer run of letters or digits, and none from a name without one", () => {
    expect(extractMinutesCodeDates("CITY COUNCIL 11/10/2020 CITY COUNCIL MINUTES Minutes")).toEqual([]);
    expect(extractMinutesCodeDates("ITEM052422")).toEqual([]);
    expect(extractMinutesCodeDates("1M052422")).toEqual([]);
    expect(extractMinutesCodeDates("M05242212")).toEqual([]);
    expect(extractMinutesCodeDates("M1324999")).toEqual([]);
    expect(extractMinutesCodeDates("draft_M052422")).toEqual(["2022-05-24"]);
  });
});

describe("extractCompactShortDates", () => {
  it("reads bare six-digit MMDDYY runs, skipping invalid calendar days and duplicates (Huntington Beach 2021-01-19)", () => {
    expect(extractCompactShortDates("Att #1 011921 rm DRAFT")).toEqual(["2021-01-19"]);
    expect(extractCompactShortDates("011921 and 011921 and 023021")).toEqual(["2021-01-19"]);
    expect(extractCompactShortDates("11192024")).toEqual([]);
  });
});

describe("extractDatesWithTitleYear", () => {
  const sept2025 = "Approve Minutes - Meetings of September 8 and 22, 2025";
  const spring2026 =
    "Approve the Minutes of the Special Meeting of March 24, 2026, and the Regular Meetings of March 24, 2026 and April 28, 2026";

  it.each([
    ["Sept. 22", sept2025, ["2025-09-22"]],
    ["Minutes Sept 8", sept2025, ["2025-09-08"]],
    ["March 24 - Special", spring2026, ["2026-03-24"]],
    ["April 28 - Regular", spring2026, ["2026-04-28"]],
    ["June 10, 2026, Special Mtg", "Approve Minutes of the May 12, May 26, June 9 and June 23 Regular City Council Meetings", []], // the year is written
    ["Minutes 8.25.26", "Approve Minutes of the August 25, 2026, City Council Workshop", []], // numeric, no month name
    ["Feb 30 - Regular", spring2026, []], // no such day
  ])("reads %j under %j as %j", (name, title, dates) => {
    expect(extractDatesWithTitleYear(name, title)).toEqual(dates);
  });

  it("reads nothing when the title names no year, or two", () => {
    expect(extractDatesWithTitleYear("Sept. 22", "Approve Minutes - Meetings of September 8 and 22")).toEqual([]);
    expect(
      extractDatesWithTitleYear("Sept. 22", "Approve Minutes - Meetings of November 23, 2020, December 14, 2020, and January 11, 2021"),
    ).toEqual([]);
  });

  it("reads each distinct date once", () => {
    expect(extractDatesWithTitleYear("March 24 - Special and March 24 - Regular", spring2026)).toEqual(["2026-03-24"]);
  });
});

describe("extractDatesBefore", () => {
  it.each([

    ["Receive and File the Draft Minutes of the May 7th Regular City Council Meeting", "2024-05-21", ["2024-05-07"]],
    ["Receive and File the Minutes of the December 1, 202 Regular City Council Meeting", "2020-12-15", ["2020-12-01"]],
    ["Minutes of December 15 and January 5", "2021-01-19", ["2020-12-15", "2021-01-05"]], // across the new year
    ["Minutes of May 21", "2024-05-21", ["2023-05-21"]], // no meeting approves its own minutes
    ["Minutes of February 29", "2025-03-10", ["2024-02-29"]], // no such day this year
    ["Minutes of February 30", "2025-03-10", []], // no such day in either year
    ["Minutes of May 7, 2024", "2024-05-21", []], // the year is written
    ["Minutes of May 7 and May 7", "2024-05-21", ["2024-05-07"]],
  ])("reads %j approved on %s as %j", (text, approvedOn, dates) => {
    expect(extractDatesBefore(text, approvedOn)).toEqual(dates);
  });

  it("refuses an approving day that is not YYYY-MM-DD", () => {
    expect(() => extractDatesBefore("May 7th", "5/21/2024")).toThrow('extractDatesBefore: "5/21/2024" is not a YYYY-MM-DD day');
  });
});

describe("textAfterDate", () => {
  it.each([

    ["City Council Regular 3/24/2026 CITY COUNCIL MINUTES M031026Special.pdf", "2026-03-24", " CITY COUNCIL MINUTES M031026Special.pdf"],

    ["02. CC Minutes 02-04-20.pdf - 2/18/2020", "2020-02-18", ""],
    ["Minutes of 2/4/2020 - 2/18/2020 - 2/4/2020 draft", "2020-02-04", " draft"], // the last place it is written
    ["CITY COUNCIL 6/9/2020 CITY COUNCIL MINUTES 5/26/2020", "2020-06-09", " CITY COUNCIL MINUTES 5/26/2020"],
    ["CITY COUNCIL 6/9/2020 CITY COUNCIL MINUTES 5/26/2020", "2020-05-26", ""],
    ["CITY COUNCIL MINUTES M052620", "2020-06-09", null], // the day is not written
  ])("reads %j after %s as %j", (text, date, after) => {
    expect(textAfterDate(text, date)).toBe(after);
  });
});

describe("datesNamingSession", () => {

  const december =
    "Approval of the City Council Minutes - That the City Council approve the minutes of the Strategic Planning " +
    "Session held on Saturday, November 8, 2025, the Closed Session, Study Session and Regular City Council " +
    "meetings held on Monday, November 10, 2025.";
  const june =
    "Approval of the City Council Minutes - That the City Council approve the minutes of the Budget Workshops held " +
    "on May 5, 2026, and May 7, 2026, Closed Session and Regular City Council meetings held on May 11, 2026.";

  it("gives each session the dates whose phrase names it, past a weekday", () => {
    expect(datesNamingSession(december, MeetingType.ClosedSession)).toEqual(["2025-11-10"]);
    expect(datesNamingSession(december, MeetingType.StudySession)).toEqual(["2025-11-10"]);
    expect(datesNamingSession(december, MeetingType.Special)).toEqual([]);
  });

  it("carries a phrase's sessions to a date it only joins on, and not to one a new phrase names", () => {

    const spring2026 =
      "Approve the Minutes of the Special Meeting of March 24, 2026, and the Regular Meetings of March 24, 2026 and April 28, 2026";
    expect(datesNamingSession(spring2026, MeetingType.Regular)).toEqual(["2026-03-24", "2026-04-28"]);
    expect(datesNamingSession(spring2026, MeetingType.Special)).toEqual(["2026-03-24"]);

    expect(datesNamingSession(june, MeetingType.StudySession)).toEqual([]);
    expect(datesNamingSession(june, MeetingType.Regular)).toEqual(["2026-05-11"]);
  });

  it("refuses a title written date first, or naming a session after its last date", () => {
    expect(datesNamingSession("Approve the May 5, 2026 Regular Meeting and May 7, 2026 Special Meeting", MeetingType.Regular)).toBeNull();
    expect(datesNamingSession("Approve the minutes of May 5, 2026 and May 7, 2026 Regular Meetings", MeetingType.Regular)).toBeNull();
  });

  it("reads every date shape, each date once, and skips one that names no calendar day", () => {

    const title =
      "the Regular Meeting of 2025-05-12, the Regular Adjourned Meeting of May 12, 2025, the Special Meeting of " +
      "5/13/25, the Closed Session of 05142025, the Study Session of 5/16/2025, and of 02/30/2025.";
    expect(datesNamingSession(title, MeetingType.Regular)).toEqual(["2025-05-12"]);
    expect(datesNamingSession(title, MeetingType.Special)).toEqual(["2025-05-13"]);
    expect(datesNamingSession(title, MeetingType.ClosedSession)).toEqual(["2025-05-14"]);
    expect(datesNamingSession(title, MeetingType.StudySession)).toEqual(["2025-05-16"]);
  });
});
