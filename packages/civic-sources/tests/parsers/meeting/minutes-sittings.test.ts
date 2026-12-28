import { describe, expect, it } from "vitest";
import { MeetingType } from "../../../src/parsers/meeting/meeting-type.js";
import {
  assessMinutesContentWithSittings,
  MINUTES_CONTENT_RULE_VERSION,
  MinutesContentReason,
} from "../../../src/parsers/meeting/minutes-content.js";
import {
  isWrappedProseLine,
  recordedMinutesCallTime,
  recordedMinutesSittings,
} from "../../../src/parsers/meeting/minutes-sittings.js";

describe("recordedMinutesSittings & assessMinutesContentWithSittings", () => {
  it("keeps MINUTES_CONTENT_RULE_VERSION at or above 25", () => {
    expect(MINUTES_CONTENT_RULE_VERSION).toBeGreaterThanOrEqual(25);
  });

  it("extracts only special for Mission Viejo 2026-03-10 Special minutes and regular for M031026", () => {
    const specialPages = [
      {
        pageNumber: 1,
        content: [
          "City Council Minutes 1 March 10, 2026",
          "MISSION VIEJO MINUTES",
          "Special City Council Meeting",
          "March 10, 2026",
          "A Special Meeting of the City Council of the City of Mission Viejo, California,",
          "was called to order by Mayor Bucknum at 4:00 p.m., on March 10, 2026.",
          "ROLL CALL",
          "Present: Council Member Kelley, Mayor Bucknum.",
          "ADJOURNMENT",
          "Mayor Bucknum adjourned the meeting at 4:45 p.m.",
        ].join("\r\n"),
      },
    ];
    const regularPages = [
      {
        pageNumber: 1,
        content: [
          "City Council Minutes 1 March 10, 2026",
          "MISSION VIEJO MINUTES",
          "City Council, Community Development Financing Authority",
          "March 10, 2026",
          "A Regular Meeting of the City Council of the City of Mission Viejo, California,",
          "was called to order by Mayor Bucknum at 5:00 p.m., on March 10, 2026.",
          "RECESS TO CLOSED SESSION AND RECONVENE",
          "At 5:05 p.m. Mayor Bucknum recessed to Closed Session.",
          "CONSENT CALENDAR",
          "Mayor Bucknum adjourned the meeting at 7:15 p.m.",
        ].join("\r\n"),
      },
    ];

    const specialResult = assessMinutesContentWithSittings(specialPages, 1, "2026-03-10");
    expect(specialResult).toEqual({
      reason: MinutesContentReason.Verified,
      dates: ["2026-03-10"],
      firstPage: 1,
      recordedSittings: [MeetingType.Special],
      recordedCallTime: "16:00",
    });

    const regularResult = assessMinutesContentWithSittings(regularPages, 1, "2026-03-10");
    expect(regularResult).toEqual({
      reason: MinutesContentReason.Verified,
      dates: ["2026-03-10"],
      firstPage: 1,
      recordedSittings: [MeetingType.ClosedSession, MeetingType.Regular],
      recordedCallTime: "17:00",
    });
  });

  it("extracts only closed-session for San Juan Capistrano 2024-01-16 Executive Session (50005) and regular for Item 3", () => {
    const execPages = [
      {
        pageNumber: 1,
        content: [
          "1 1/16/2024",
          "MINUTES",
          "January 16, 2024",
          "SAN JUAN CAPISTRANO CITY COUNCIL",
          "EXECUTIVE SESSION MEETING",
          "Mayor Farias called the January 16, 2024, Regular Executive Session meeting of the",
          "City Council to order at 3:30 p.m., in the City Council Chamber.",
          "ROLL CALL",
          "EXECUTIVE SESSION (610.85)",
          "An Executive Session was held for the following purposes.",
        ].join("\r\n"),
      },
    ];
    const regularPages = [
      {
        pageNumber: 1,
        content: [
          "1 1/16/2024",
          "MINUTES",
          "January 16, 2024",
          "SAN JUAN CAPISTRANO CITY COUNCIL",
          "REGULAR MEETING",
          "BUSINESS SESSION:",
          "Mayor Farias called the Regular meeting of January 16, 2024, of the City Council of the",
          "City of San Juan Capistrano to order at 5:20 p.m.",
          "ROLL CALL:",
        ].join("\r\n"),
      },
    ];

    expect(assessMinutesContentWithSittings(execPages, 1, "2024-01-16").recordedSittings).toEqual([
      MeetingType.ClosedSession,
    ]);
    expect(assessMinutesContentWithSittings(regularPages, 1, "2024-01-16").recordedSittings).toEqual([
      MeetingType.Regular,
    ]);
  });

  it("preserves combined multi-sitting documents including Anaheim action agendas and regular/study-session minutes", () => {
    const anaheimCombined = [
      {
        pageNumber: 1,
        content: [
          "ANAHEIM CITY COUNCIL",
          "ACTION AGENDA",
          "JANUARY 28, 2020",
          "ORDER OF BUSINESS: Public sessions of all regular meetings begin at 5:00 P.M.",
        ].join("\r\n"),
      },
      {
        pageNumber: 2,
        content: [
          "2 January 28, 2020",
          "ANAHEIM CITY COUNCIL",
          "JANUARY 28, 2020",
          "Call to order the Anaheim City Council. 3:02 P.M.",
          "3:00 P.M. – WORKSHOP 3:02 P.M.",
          "Mayor Sidhu recessed the City Council at 5:01 P.M. and reconvened at 5:13 P.M.",
        ].join("\r\n"),
      },
      {
        pageNumber: 3,
        content: [
          "3 January 28, 2020",
          "5:00 P.M. - CITY COUNCIL 7:44 P.M.",
          "CONSENT CALENDAR:",
          "MOTION: LK/TO Waive reading and adopt the consent calendar. APPROVED VOTE: 7-0.",
        ].join("\r\n"),
      },
    ];

    const assessed = assessMinutesContentWithSittings(anaheimCombined, 3, "2020-01-28");
    expect(assessed.reason).toBe(MinutesContentReason.Verified);
    expect(assessed.recordedSittings).toEqual([MeetingType.Regular, MeetingType.StudySession]);
  });

  it("handles adjourned regular, adjourned special, regular-and-special commas, table cells, and generic-header regular minutes", () => {
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "ANAHEIM CITY COUNCIL",
            "REGULAR AND REGULAR ADJOURNED MEETING",
            "OF DECEMBER 8, 2020",
            "The regular meeting of December 8, 2020 was called to order at 3:00 P.M.",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Adjourned, MeetingType.Regular]);

    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "MINUTES OF ADJOURNED SPECIAL MEETING",
            "Mayor Nguyen called the Adjourned Special Meeting to order at 8:12 p.m.",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Adjourned, MeetingType.Special]);

    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "Minutes City Council Regular, and Special Meetings",
            "| CLOSED SESSION / STUDY SESSION |",
            "| --- |",
            "ADJOURNED JOINT MEETING",
            "Mayor adjourned the meeting at 9:00 p.m.",
          ].join("\n"),
        },
      ]),
    ).toEqual([
      MeetingType.Adjourned,
      MeetingType.ClosedSession,
      MeetingType.Regular,
      MeetingType.Special,
      MeetingType.StudySession,
    ]);

    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "MINUTES OF CITY COUNCIL MEETING",
            "OF THE CITY OF BUENA PARK",
            "HELD NOVEMBER 15, 2022",
            "CALL TO ORDER",
            "The City Council met in a special session at 5:00 p.m.",
            "CONSENT CALENDAR (1 - 13)",
            "STUDY SESSION (23 - 27)",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Special, MeetingType.StudySession]);

    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "MINUTES OF CITY COUNCIL MEETING",
            "OF THE CITY OF BUENA PARK",
            "HELD MAY 23, 2023",
            "CALL TO ORDER",
            "Mayor Brown called the meeting to order at 5:00 p.m.",
            "STUDY SESSION (1 - 2)",
            "CONSENT CALENDAR (3 - 10)",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Regular, MeetingType.StudySession]);

    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "ORDER OF BUSINESS: Public sessions of all regular meetings begin at 5:00 P.M.",
            "1. First item",
          ].join("\n"),
        },
        {
          pageNumber: 2,
          content: [
            "CITY COUNCIL MINUTES",
            "WORKSHOP",
            "No closed session was held.",
            "The next regular meeting will be held next Tuesday.",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Regular, MeetingType.StudySession]);
  });

  it("isolates multi-date slices so a later meeting heading does not leak into an earlier date, and returns [] or null appropriately", () => {
    const multiDate = [
      {
        pageNumber: 1,
        content: [
          "CITY COUNCIL SPECIAL MEETING MINUTES",
          "May 5, 2025",
          "Mayor Smith called the Special Meeting to order at 4:00 p.m.",
          "Mayor Smith adjourned the meeting at 4:30 p.m.",
        ].join("\n"),
      },
      {
        pageNumber: 2,
        content: [
          "CITY COUNCIL REGULAR MEETING MINUTES",
          "May 19, 2025",
          "Mayor Smith called the Regular Meeting to order at 6:00 p.m.",
          "Mayor Smith adjourned the meeting at 8:00 p.m.",
        ].join("\n"),
      },
    ];

    const first = assessMinutesContentWithSittings(multiDate, 2, "2025-05-05");
    expect(first.reason).toBe(MinutesContentReason.Verified);
    expect(first.recordedSittings).toEqual([MeetingType.Special]);

    const second = assessMinutesContentWithSittings(multiDate, 2, "2025-05-19");
    expect(second.reason).toBe(MinutesContentReason.Verified);
    expect(second.recordedSittings).toEqual([MeetingType.Regular]);

    const coverThenDated = [
      {
        pageNumber: 1,
        content: [
          "ANAHEIM CITY COUNCIL",
          "ACTION AGENDA",
          "3:00 P.M. – WORKSHOP",
        ].join("\n"),
      },
      {
        pageNumber: 2,
        content: [
          "CITY COUNCIL REGULAR MEETING MINUTES",
          "June 9, 2020",
          "Mayor called the Regular Meeting to order at 5:00 p.m.",
          "Mayor adjourned the meeting at 8:00 p.m.",
        ].join("\n"),
      },
    ];
    const singleWithCover = assessMinutesContentWithSittings(coverThenDated, 2, "2020-06-09");
    expect(singleWithCover.reason).toBe(MinutesContentReason.Verified);
    expect(singleWithCover.firstPage).toBe(2);
    expect(singleWithCover.recordedSittings).toEqual([MeetingType.Regular, MeetingType.StudySession]);

    const wrongDate = assessMinutesContentWithSittings(multiDate, 2, "2025-06-02");
    expect(wrongDate.reason).toBe(MinutesContentReason.WrongDate);
    expect(wrongDate.recordedSittings).toBeNull();

    const untitled = assessMinutesContentWithSittings(
      [
        {
          pageNumber: 1,
          content: [
            "CITY COUNCIL MINUTES",
            "June 2, 2025",
            "Mayor Smith called the meeting to order at 6:00 p.m.",
            "Approval of minutes of the May 19, 2025 Regular Meeting.",
            "Mayor Smith adjourned the meeting at 7:00 p.m.",
          ].join("\n"),
        },
      ],
      1,
      "2025-06-02",
    );
    expect(untitled.reason).toBe(MinutesContentReason.Verified);
    expect(untitled.recordedSittings).toEqual([]);
  });

  it("does not add regular to a generic-header closed-session-only document without regular business", () => {
    const closedOnly = [
      {
        pageNumber: 1,
        content: [
          "CITY COUNCIL MINUTES",
          "June 13, 2022",
          "CALL TO ORDER",
          "The City Council met in Closed Session at 5:30 p.m.",
          "ROLL CALL",
          "ADJOURNMENT",
          "The meeting adjourned at 6:00 p.m.",
        ].join("\n"),
      },
    ];
    expect(recordedMinutesSittings(closedOnly)).toEqual([MeetingType.ClosedSession]);
    expect(recordedMinutesSittings([{ pageNumber: 1, content: "   " }])).toEqual([]);
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "Minutes June 13, 2022 Vol. 53 Pg. 1",
            "CLOSED SESSION / STUDY SESSION",
            "No closed session scheduled.",
            "CALL TO ORDER",
            "Mayor convened in a workshop session at 4:00 p.m.",
            "CLOSED SESSION " + "x".repeat(160),
            "REGULAR BUSINESS",
          ].join("\n"),
        },
        {
          pageNumber: 2,
          content: [
            "City Council Minutes 2 June 13, 2022",
            "Continuation prose with no heading.",
          ].join("\n"),
        },
        {
          pageNumber: 3,
          content: [
            "Page 3 header without the m-word",
            "City Council Minutes 3 June 13, 2022",
            "Continuation prose.",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.ClosedSession, MeetingType.Regular, MeetingType.StudySession]);
  });

  it("extracts normalized 24-hour opening call-to-order times and separates distinct same-day sessions", () => {

    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content:
            "MINUTES OF A SPECIAL MEETING OF THE BUENA PARK CITY COUNCIL HELD JANUARY 28, 2020\n" +
            "The City Council met in a special meeting on Tuesday, January 28, 2020, at 2:30 p.m.",
        },
      ]),
    ).toBe("14:30");
    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content:
            "MINUTES OF A SPECIAL MEETING OF THE BUENA PARK CITY COUNCIL HELD JANUARY 28, 2020\n" +
            "The City Council met in a special meeting on Tuesday, January 28, 2020, at 3: 30 p. m.",
        },
      ]),
    ).toBe("15:30");

    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content:
            "[Title: CLOSED SESSION] 3:00 PM CALL TO ORDER Mayor Nguyen called the Special Meeting " +
            "of the City Council to order at 3:10 p.m., on Thursday, July 23, 2026.",
        },
      ]),
    ).toBe("15:10");

    const mv = assessMinutesContentWithSittings(
      [
        {
          pageNumber: 1,
          content:
            "MISSION VIEJO MINUTES\nSpecial City Council Meeting\nMarch 10, 2026\n" +
            "A Special Meeting of the City Council was called to order by Mayor Bucknum at 4:30 p.m., on March 10, 2026.",
        },
      ],
      1,
      "2026-03-10",
    );
    expect(mv.recordedCallTime).toBe("16:30");

    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content: "At 12:15 a.m., Mayor Smith called the meeting to order.",
        },
      ]),
    ).toBe("00:15");
    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content: "CALL TO ORDER: 12:05 p.m.",
        },
      ]),
    ).toBe("12:05");
    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content: "A Regular Meeting was called to order on 6/9/2026 12:00:00 AM.\nA. ROLL CALL - 3:00 p.m.",
        },
      ]),
    ).toBe("15:00");
    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content: "9:30 AM - STUDY SESSION\nMayor convened the session.",
        },
      ]),
    ).toBe("09:30");

    expect(
      recordedMinutesCallTime([
        {
          pageNumber: 1,
          content: "Mayor called the meeting to order at 13:00 p.m. and 0:10 a.m. and 5:75 p.m.",
        },
      ]),
    ).toBeNull();
    expect(recordedMinutesCallTime([{ pageNumber: 1, content: "CITY COUNCIL MINUTES\nNo time listed." }])).toBeNull();
    expect(recordedMinutesCallTime([])).toBeNull();
  });

  it("does not add regular to special minutes via open-session business headings or wrapped prose (Buena Park 60259, 60412, controls)", () => {

    const bp60259 = [
      {
        pageNumber: 1,
        content: [
          "MINUTES OF CITY COUNCIL MEETING",
          "OF THE CITY OF BUENA PARK",
          "HELD AUGUST 21, 2023",
          "Vol. 53 Pg. 402",
          "CALL TO ORDER",
          "The City Council met in a special session on Monday, August 21, 2023, at 5: 00 p. m. in the City",
          "Council Chamber of the Civic Center, 6650 Beach Boulevard, Buena Park, California, Mayor",
          "Brown presiding.",
          "ORAL COMMUNICATIONS",
          "CALL TO ORDER 5 P. M.",
          "PUBLIC HEARING ( 1)",
        ].join("\n"),
      },
    ];
    expect(recordedMinutesSittings(bp60259)).toEqual([MeetingType.Special]);

    const bp60412 = [
      {
        pageNumber: 1,
        content: [
          "MINUTES OF A SPECIAL MEETING",
          "OF THE BUENA PARK CITY COUNCIL",
          "HELD OCTOBER 13, 2020",
          "CALL TO ORDER",
          "The City Council met in a special meeting on Tuesday, October 13, 2020, at 3:30 p.m., in the",
          "Council Chamber of the Civic Center, 6650 Beach Boulevard, Buena Park, California, Mayor",
          "Smith presiding.",
          "(d)(2) must be added to the agenda. There is a need to take immediate action before the next",
          "Regular City Council Meeting and the need came to the attention of the City Council after the",
          "agenda was posted.",
          "CLOSED SESSION (1 9)",
          "Mayor Smith stated the need for a closed session as scheduled and ordered the meeting into",
          "closed session in the City Council Conference Room.",
        ].join("\n"),
      },
    ];
    expect(recordedMinutesSittings(bp60412)).toEqual([MeetingType.ClosedSession, MeetingType.Special]);

    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "MINUTES OF CITY COUNCIL MEETING",
            "OF THE CITY OF BUENA PARK",
            "HELD APRIL 25, 2023",
            "CALL TO ORDER",
            "The City Council met in a regular session on Tuesday, April 25, 2023, at 5: 00 p. m. in the City",
            "CITY MANAGER REPORT",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Regular]);
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "MINUTES OF CITY COUNCIL MEETING",
            "OF THE CITY OF BUENA PARK",
            "HELD AUGUST 24, 2022",
            "CALL TO ORDER",
            "The City Council met in a special session on Wednesday, August 24, 2022, at 11: 00 a. m., via",
            "video conference, Mayor Park presiding.",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Special]);
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "MINUTES OF A SPECIAL MEETING",
            "OF THE BUENA PARK CITY COUNCIL AND",
            "HELD JANUARY 14, 2020",
            "The City Council met in a special meeting on Tuesday, January 14, 2020, at 3:30 p.m., in the",
            "CLOSED SESSION (1 - 6) (Adjourn to Conference Room)",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.ClosedSession, MeetingType.Special]);

    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "1",
            "CITY COUNCIL/SUCCESSOR AGENCY TO THE YORBA LINDA REDEVELOPMENT",
            "AGENCY JOINT MEETING",
            "MINUTES",
            "CALL TO ORDER",
            "CLOSED SESSION",
            "CONSENT CALENDAR",
            "3. APPROVAL OF THE MINUTES OF THE JANUARY 14, 2022 CITY COUNCIL /",
            "SUCCESSOR AGENCY TO THE YORBA LINDA REDEVELOPMENT AGENCY",
            "SPECIAL MEETING",
          ].join("\n"),
        },
        {
          pageNumber: 5,
          content: [
            "5",
            "Council/Successor Agency to the Yorba Linda Redevelopment Agency joint special",
            "meeting.",
            "4. APPROVAL OF THE MINUTES OF THE JANUARY 18, 2022 CITY COUNCIL",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.ClosedSession, MeetingType.Regular]);
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "ANAHEIM CITY COUNCIL",
            "CALL TO ORDER",
            "3: 30 P. M. - CLOSED SESSION",
            "CONSENT CALENDAR",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.ClosedSession, MeetingType.Regular]);
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "Minutes",
            "City Council/Public Financing Authority Regular Minutes",
            "Housing Authority Special Minutes",
            "CLOSED SESSION",
          ].join("\n"),
        },
        {
          pageNumber: 5,
          content: [
            "Council/PFA Minutes",
            "September 19, 2023",
            "Page 5 of 11",
            "Pat Rivera, a 50-year resident, was called to speak and shared his observations of the September 14",
            "Special Meeting regarding the proposed Charter amendments, and thanked City Council for creating",
            "approve and adopt the City Council/Public Financing regular, and Housing Authority",
            "special meeting minutes dated April 6, 2020, as written and on file.",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.ClosedSession, MeetingType.Regular, MeetingType.Special]);
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "CITY OF FULLERTON",
            "CITY COUNCIL / SUCCESSOR AGENCY",
            "CLOSED SESSION MINUTES",
            "CITY COUNCIL / SUCCESSOR AGENCY",
            "regular meeting MINUTES",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.ClosedSession, MeetingType.Regular]);
    expect(
      recordedMinutesSittings([
        {
          pageNumber: 1,
          content: [
            "MINUTES OF THE CITY COUNCIL",
            "OF THE CITY OF LOS ALAMITOS",
            "special MEETING - December 6, 2021",
          ].join("\n"),
        },
        {
          pageNumber: 2,
          content: [
            "CITY OF LOS ALAMITOS",
            "MINUTES",
            "Special Meeting",
          ].join("\n"),
        },
      ]),
    ).toEqual([MeetingType.Special]);

    expect(isWrappedProseLine(undefined, "Regular Meeting")).toBe(false);
    expect(isWrappedProseLine("   ", "Regular Meeting")).toBe(false);
    expect(isWrappedProseLine("Final Minutes of the", "Regular Meeting")).toBe(false);
    expect(isWrappedProseLine("Summary of the", "REGULAR MEETING")).toBe(false);
    expect(isWrappedProseLine("before the next", "Regular City Council Meeting")).toBe(true);
    expect(isWrappedProseLine("observations of the September 14", "Special Meeting regarding")).toBe(true);
    expect(isWrappedProseLine("Special Meetings are held as noticed", "Adjourned Regular Meeting November 14, 2022")).toBe(false);
    expect(isWrappedProseLine("Council approved", "Regular Meeting.")).toBe(true);
    expect(isWrappedProseLine("Council approved", "Regular Meeting of June 2023")).toBe(true);
    expect(isWrappedProseLine("September 14, 2023", "meeting adjourned")).toBe(true);
    expect(isWrappedProseLine("September 14, 2023.", "meeting adjourned")).toBe(false);
  });
});
