import { describe, expect, it } from "vitest";

import {
  MEETING_TYPE_PRECEDENCE,
  MeetingType,
  meetingTypeNamed,
  meetingTypesNamed,
  normalizeMeetingType,
  recordingSitting,
  requireMeetingType,
  type MeetingTypeEvidence,
} from "../../../src/parsers/meeting/meeting-type.js";

function evidence(overrides: Partial<MeetingTypeEvidence> & { readonly name: string }): MeetingTypeEvidence {
  return {
    name: overrides.name,
    declared: overrides.declared ?? null,
    cancelled: overrides.cancelled ?? false,
    printedNotice: overrides.printedNotice ?? null,
    comment: overrides.comment ?? null,
    fileSuffix: overrides.fileSuffix ?? null,
    bodyLabel: overrides.bodyLabel ?? null,
    bodyName: overrides.bodyName ?? null,
  };
}

describe("MeetingType", () => {
  it("is the closed vocabulary, most-specific first", () => {
    expect(Object.values(MeetingType)).toEqual([
      "cancelled",
      "continuance",
      "closed-session",
      "study-session",
      "adjourned",
      "special",
      "regular",
    ]);
  });

  it("declares one precedence table ordered strongest evidence first", () => {
    expect(MEETING_TYPE_PRECEDENCE.map((step) => step.source)).toEqual([
      "cancelled",
      "printedNotice.notice",
      "declared",
      "name",
      "comment",
      "printedNotice.sitting",
      "fileSuffix",
    ]);
  });
});

describe("normalizeMeetingType — declared cancellation flag and printed notice", () => {
  it("outranks every text signal", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "May 19, 2026, Regular Meeting",
          cancelled: true,
        }),
      ),
    ).toBe("cancelled");
  });

  it("a false flag does not suppress name inference", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "May 27, 2025, Special Meeting",
          cancelled: false,
        }),
      ),
    ).toBe("special");
  });

  it("prefers an itemless printed notice over declared type and name", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council Meeting Agenda",
          declared: "CITY COUNCIL REGULAR",
          bodyLabel: "CITY COUNCIL",
          printedNotice: { notice: MeetingType.Cancelled, sitting: null },
        }),
      ),
    ).toBe(MeetingType.Cancelled);
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council Meeting Agenda",
          printedNotice: { notice: MeetingType.Adjourned, sitting: MeetingType.Regular },
        }),
      ),
    ).toBe(MeetingType.Adjourned);
  });
});

describe("normalizeMeetingType — OnBase composite declared values", () => {
  it("reads the type out of a body+type composite", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "Planning Commission",
          declared: "PLANNING COMMISSION REGULAR",
          bodyLabel: "PLANNING COMMISSION",
        }),
      ),
    ).toBe("regular");
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council",
          declared: "CITY COUNCIL SPECIAL",
          bodyLabel: "CITY COUNCIL",
        }),
      ),
    ).toBe("special");
  });

  it("prefers the more specific token in ADJOURNED REGULAR", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council",
          declared: "CITY COUNCIL ADJOURNED REGULAR",
          bodyLabel: "CITY COUNCIL",
        }),
      ),
    ).toBe("adjourned");
  });

  it("treats a body-only declared value as regular", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "Sustainability Commission Meeting",
          declared: "SUSTAINABILITY COMMISSION",
          bodyLabel: "SUSTAINABILITY COMMISSION",
        }),
      ),
    ).toBe("regular");
  });

  it("does not let a body name containing a type token classify itself", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "Special Districts Committee Meeting",
          declared: "SPECIAL DISTRICTS COMMITTEE",
          bodyLabel: "SPECIAL DISTRICTS COMMITTEE",
        }),
      ),
    ).toBe("regular");
  });

  it("passes a type-only declared value through unchanged", () => {
    expect(
      normalizeMeetingType(evidence({ name: "Board Meeting", declared: "SPECIAL" })),
    ).toBe("special");
  });

  it("leaves the declared value alone when the label does not prefix it", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "Board Meeting",
          declared: "FINANCE COMMISSION SPECIAL",
          bodyLabel: "PLANNING COMMISSION",
        }),
      ),
    ).toBe("special");
  });

  it("ignores an empty body label", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "Board Meeting",
          declared: "ADJOURNED REGULAR",
          bodyLabel: "",
        }),
      ),
    ).toBe("adjourned");
  });

  it("falls back to the name when the declared value carries no qualifier", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "Closed Session Briefing",
          declared: "HOTEL IMPROVEMENT DISTRICT OPERATING COMMITTEE",
          bodyLabel: "HOTEL IMPROVEMENT DISTRICT OPERATING COMMITTEE",
        }),
      ),
    ).toBe("closed-session");
  });

  it("ignores an empty declared string", () => {
    expect(normalizeMeetingType(evidence({ name: "Study Session", declared: "" }))).toBe(
      "study-session",
    );
  });
});

describe("normalizeMeetingType — name inference", () => {
  it.each([
    ["CITY COUNCIL REGULAR MEETING", "regular"],
    ["CITY COUNCIL SPECIAL MEETING", "special"],
    ["CITY COUNCIL ADJOURNED REGULAR MEETING", "adjourned"],
    ["NOTICE OF ADJOURNMENT - FEBRUARY 10, 2026", "adjourned"],
    ["Notice of Cancellation", "cancelled"],
    ["FINANCE COMMISSION REGULAR MEETING - CANCELED", "cancelled"],
    ["City Council / Planning Agency Meeting - DARK", "cancelled"],
    ["Dark Sky Ordinance Study Session", "study-session"],
    ["NOTICE OF CONTINUANCE", "continuance"],
    ["Regular Meeting continued to June 3", "continuance"],
    ["Closed Session", "closed-session"],
    ["City Council Meeting (Executive Session)", "closed-session"],
    ["City Council Special Meeting (Executive Session)", "closed-session"],
    ["Executive Sessions are held in the Council Caucus Room", "regular"],
    ["Study Session", "study-session"],
    ["Board Workshop", "study-session"],
    ["Regular Meeting of the Board of Education", "regular"],
  ])("classifies %j as %j", (name, expected) => {
    expect(normalizeMeetingType(evidence({ name }))).toBe(expected);
  });

  it.each([
    ["Regular Meeting of the City Council/Closed Session-5:30 pm/Regular Meeting-7:00 pm", "regular"],
    ["Regular Meeting of the City Council/Special Closed Session-5:00 pm/Regular Meeting-6:00 pm", "regular"],
    ["3pm Closed Session; 5pm Regular City Council Meeting", "regular"],
    ["3:00pm Closed Session, 5:00pm Regular City Council Meeting", "regular"],
    ["Special Closed Session and Regular City Council Meeting", "regular"],
    ["Regular City Council and Special Housing Authority Meeting", "regular"],
    ["Regular City Council Meeting, Special Closed Session, and Special Housing Authority", "regular"],
    ["City Council - Special Closed Session Meeting and Regular Meeting", "regular"],
    ["Special Study Session & Joint Regular Meeting", "regular"],
    ["5:00 Regular City Council Meeting (no Closed Session)", "regular"],
  ])("classifies the compound %j as %j", (name, expected) => {
    expect(normalizeMeetingType(evidence({ name }))).toBe(expected);
  });

  it.each([
    ["City Council Regular Meeting (Closed Session)", "closed-session"],
    ["ADJOURNED REGULAR / SPECIAL JOINT", "adjourned"],
    ["Joint Special / Joint Special Study Session w/PC Joint Regular Meeting", "study-session"],
    [
      "Agenda and Staff Report for Special City Council Meeting on December 15, 2020 - " +
        "Immediately Following the Regular City Council Meeting",
      "special",
    ],
    ["Regular Meeting of the City Council/Closed Session-5:30 pm/Regular Meeting-7:00 pm - Cancelled", "cancelled"],
    ["Special Meeting, Closed Session", "closed-session"],
  ])("keeps the qualifier of %j as %j", (name, expected) => {
    expect(normalizeMeetingType(evidence({ name }))).toBe(expected);
  });

  const JOINT = "CITY COUNCIL REGULAR MEETING AND SPECIAL JOINT MEETING WITH THE GREAT PARK BOARD";

  it.each([
    [JOINT, "great park", "special"],
    [JOINT, "council", "regular"],
    [JOINT, "planning commission", "regular"],
    [JOINT, "", "regular"],
    ["CITY COUNCIL REGULAR MEETING / REGULAR JOINT MEETING WITH THE GREAT PARK BOARD / CLOSED SESSION", "great park", "regular"],
    ["SPECIAL MEETING OF THE GREAT PARK BOARD", "great park", "special"],
    ["/ SPECIAL JOINT MEETING WITH THE GREAT PARK BOARD, REGULAR MEETING", "great park", "special"],
    [
      "SPECIAL JOINT MEETING OF THE COMMUNITY SERVICES COMMISSION, FINANCE COMMISSION, PLANNING " +
        "COMMISSION, TRANSPORTATION COMMISSION, AND SENIOR CITIZENS COUNCIL",
      "finance commission",
      "special",
    ],
  ])("classifies %j for the body named %j as %j", (name, bodyName, expected) => {
    expect(normalizeMeetingType(evidence({ name, bodyName }))).toBe(expected);
  });

  it("reads the guest's sitting out of a declared value too", () => {
    expect(
      normalizeMeetingType(evidence({ name: "Meeting", declared: JOINT, bodyName: "great park" })),
    ).toBe("special");
  });

  it("resolves an unqualified name to regular", () => {
    expect(normalizeMeetingType(evidence({ name: "Board of Directors' Meeting" }))).toBe(
      "regular",
    );
  });

  it("does not false-match a type token inside a longer word", () => {
    expect(
      normalizeMeetingType(evidence({ name: "Housing Specialist Briefing" })),
    ).toBe("regular");
  });

  it.each([
    ["20250419_Minutes_Special", "special"],
    ["20220118_Minutes_Regular", "regular"],
    ["20230726_Minutes_Adjourned", "adjourned"],
    ["20200324_Cancelled_Meeting", "cancelled"],
    ["Minutes_Closed_Session", "closed-session"],
    ["Minutes_Study_Session", "study-session"],
    ["Minutes_Continued2020", "continuance"],
    ["Special2", "special"],
  ])("reads the file name %j as %j", (name, expected) => {
    expect(normalizeMeetingType(evidence({ name }))).toBe(expected);
  });

  it.each([
    ["CC MIN 03-16-2020 Emergency Meeting", "special"],
    ["City Council Emergency Meeting", "special"],
    ["Emergency_Meeting", "special"],
    ["2020-03-17 CC A 4PM EMERGENCY", "special"],
  ])("reads the emergency meeting %j as %j", (name, expected) => {
    expect(normalizeMeetingType(evidence({ name }))).toBe(expected);
  });

  it.each([
    ["Ratify the Proclamation of a Local Emergency"],
    ["Local Emergency\nMeeting of the City Council"],
    ["Emergency Meetings Ordinance Briefing"],
    ["Specialized Training"],
    ["Readjourned Briefing"],
  ])("reads %j as no qualifier", (name) => {
    expect(normalizeMeetingType(evidence({ name }))).toBe("regular");
  });
});

describe("normalizeMeetingType — comments, printed sitting, and file suffix", () => {

  it.each<[string, string | null, string | null, MeetingType]>([
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "CLOSED SESSION", MeetingType.ClosedSession],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "Special Closed Session", MeetingType.ClosedSession],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "SPECIAL JOINT CLOSED SESSION MEETING", MeetingType.ClosedSession],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "Special Meeting", MeetingType.Special],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "Emergency Meeting", MeetingType.Special],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "Special Meeiting", MeetingType.Special],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "SPECIAL CITY COUNCIL AND PLANNING COMMISSION JOINT STUDY SESSION", MeetingType.StudySession],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "Strategic Planning Retreat/Workshop", MeetingType.StudySession],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "Adjourned Regular Meeting\r\n5:00 PM Closed Session\r\n6:00 PM Regular Session", MeetingType.Adjourned],
    ["City Council", null, "CLOSED SESSION", MeetingType.ClosedSession],
    ["City Council", null, "CLOSED SESSSION", MeetingType.ClosedSession],
    ["City Council", null, "EXECUTIVE SESSION", MeetingType.ClosedSession],
    ["City Council", null, "STUDY SESSION", MeetingType.StudySession],
    ["City Council", null, "STUDY SESSSION", MeetingType.StudySession],
    ["City Council", null, "SPECIAL MEETING", MeetingType.Special],

    ["City Council", "City Council", "Joint Meeting with the Orange Industrial Development Authority\r\n\r\n5:00 PM Closed Session\r\n6:00 PM Regular Session", MeetingType.Regular],
    ["REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*", "*Note: All agency memberships are reflected in the title \"Council Member\"\r\n4:00 P.M. Closed Session", MeetingType.Regular],
    ["City Council", "City Council", "STUDY SESSION - 4:00 P.M. (PUBLIC WELCOME)", MeetingType.Regular],
    ["City Council", "City Council", "Closed Session - 6:00 PM Via Teleconference/Web Conference Only", MeetingType.Regular],
    ["City Council", "City Council", "Special Meetings of the Housing Authority, Parking Authority and Successor Agency", MeetingType.Regular],
    ["City Council", "City Council", "SPECIAL AMENDED AGENDA\r\n4:00 P.M. Closed Session", MeetingType.Regular],
    ["City Council", "City Council", "   ", MeetingType.Regular],
    ["City Council", "City Council", null, MeetingType.Regular],
  ])("resolves name=%j bodyLabel=%j comment=%j as %s", (name, bodyLabel, comment, expected) => {
    expect(normalizeMeetingType(evidence({ name, bodyLabel, comment }))).toBe(expected);
  });

  it("treats a written regular at each row as binding evidence over lower rows", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "Closed Session",
          declared: "PLANNING COMMISSION REGULAR",
          bodyLabel: "PLANNING COMMISSION",
          comment: "CLOSED SESSION",
          printedNotice: { notice: null, sitting: MeetingType.Special },
          fileSuffix: "SP",
        }),
      ),
    ).toBe(MeetingType.Regular);
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council Regular Meeting",
          comment: "CLOSED SESSION",
          printedNotice: { notice: null, sitting: MeetingType.Special },
          fileSuffix: "SP",
        }),
      ),
    ).toBe(MeetingType.Regular);
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council",
          bodyLabel: "City Council",
          comment: "Joint Meeting with the Orange Industrial Development Authority\r\n\r\n5:00 PM Closed Session\r\n6:00 PM Regular Session",
          printedNotice: { notice: null, sitting: MeetingType.ClosedSession },
          fileSuffix: "SP",
        }),
      ),
    ).toBe(MeetingType.Regular);
    expect(
      normalizeMeetingType(
        evidence({
          name: "2023-04-25 CC A 5PM SP",
          printedNotice: { notice: null, sitting: MeetingType.Regular },
          fileSuffix: "SP",
        }),
      ),
    ).toBe(MeetingType.Regular);
  });

  it("keeps explicit name type over a conflicting printed sitting heading", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council Meeting (Executive Session)",
          printedNotice: { notice: null, sitting: MeetingType.Regular },
          bodyName: "council",
        }),
      ),
    ).toBe(MeetingType.ClosedSession);
  });

  it("uses printed sitting when name names no type", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "City Council Meeting",
          printedNotice: { notice: null, sitting: MeetingType.Special },
          bodyName: "council",
        }),
      ),
    ).toBe(MeetingType.Special);
  });

  it("prefers printed sitting over fileSuffix and falls back to fileSuffix when print names none", () => {
    expect(
      normalizeMeetingType(
        evidence({
          name: "2023-04-25 CC A 5PM SP",
          printedNotice: { notice: null, sitting: MeetingType.Regular },
          fileSuffix: "SP",
        }),
      ),
    ).toBe(MeetingType.Regular);
    expect(
      normalizeMeetingType(
        evidence({
          name: "2023-08-21 CC A 5PM SP",
          printedNotice: { notice: null, sitting: MeetingType.Special },
          fileSuffix: "SP",
        }),
      ),
    ).toBe(MeetingType.Special);
    expect(
      normalizeMeetingType(
        evidence({
          name: "2020-01-28 CC A 230PM SP",
          printedNotice: { notice: null, sitting: null },
          fileSuffix: "SP",
        }),
      ),
    ).toBe(MeetingType.Special);
    expect(
      normalizeMeetingType(
        evidence({
          name: "2020-01-28 CC A 230PM",
          fileSuffix: "Closed Session",
        }),
      ),
    ).toBe(MeetingType.ClosedSession);
    expect(
      normalizeMeetingType(
        evidence({
          name: "2020-01-28 CC A 230PM",
          fileSuffix: "   ",
        }),
      ),
    ).toBe(MeetingType.Regular);
    expect(
      normalizeMeetingType(
        evidence({
          name: "2020-01-28 CC A 230PM",
          fileSuffix: "AM",
        }),
      ),
    ).toBe(MeetingType.Regular);
  });
});

describe("requireMeetingType", () => {
  it("narrows every canonical value", () => {
    for (const type of Object.values(MeetingType)) {
      expect(requireMeetingType(type, "f")).toBe(type);
    }
  });

  it.each([
    ["Regular"],
    ["Regular Meeting"],
    ["Canceled"],
    ["PLANNING COMMISSION REGULAR"],
  ])("rejects the pre-canonical value %j", (value) => {
    expect(() => requireMeetingType(value, "meeting.meeting_type")).toThrow(
      /meeting\.meeting_type must be one of/,
    );
  });

  it("rejects a non-string", () => {
    expect(() => requireMeetingType(42, "f")).toThrow(/must be one of/);
  });

  it("names the normalizer in the error so the fix is obvious", () => {
    expect(() => requireMeetingType("Regular", "f")).toThrow(
      /normalizeMeetingType/,
    );
  });
});

describe("meetingTypeNamed", () => {
  it.each([
    ["A. Minutes - Closed Session 01272025", MeetingType.ClosedSession],
    ["A. Minutes - Special Closed Session", MeetingType.ClosedSession],
    ["B. Minutes - Water Sewer Study Session", MeetingType.StudySession],
    ["Attachment 1 - 10282025 Study Session Minutes", MeetingType.StudySession],
    ["B. Minutes - Budget Workshop Study Session", MeetingType.StudySession],
    ["B. Minutes - Joint Special CC-PC 07202026", MeetingType.Special],
    ["DRAFT 6-2-2020 SPECIAL MINUTES", MeetingType.Special],
    ["B. Minutes - Regular Meeting 10282024", MeetingType.Regular],
    ["DRAFT 6-2-2020 REGULAR MINUTES", MeetingType.Regular],
    ["20220118_Minutes_Regular", MeetingType.Regular],
    ["20250419_Minutes_Special", MeetingType.Special],
    ["09-24-2025_SpecialMtg-Min DRAFT", MeetingType.Special],
    ["09-24-2025_RegMtg-Min DRAFT", MeetingType.Regular],
  ])("reads %j as %s", (name, type) => {
    expect(meetingTypeNamed(name)).toBe(type);
  });

  it.each([
    ["06.20.2023 Minutes"],
    ["DRAFT MINUTES"],
    ["B. Minutes - BW CIP 05152024 - CM Revised"],
    ["STAFF REPORT"],
  ])("reads %j as naming no type, where a meeting name would read regular", (name) => {
    expect(meetingTypeNamed(name)).toBeNull();
    expect(normalizeMeetingType(evidence({ name }))).toBe(MeetingType.Regular);
  });
});

describe("meetingTypesNamed", () => {
  it("reads every type a phrase names, regular included", () => {
    expect([...meetingTypesNamed(", and the Closed Session and Regular City Council Meetings held on ")]).toEqual([
      MeetingType.ClosedSession,
      MeetingType.Regular,
    ]);
    expect([
      ...meetingTypesNamed("the Special Closed Session Meeting and the Special Joint Meeting of the City Council held on "),
    ]).toEqual([MeetingType.ClosedSession, MeetingType.Special]);
  });

  it("reads none from a phrase naming no session", () => {
    expect(meetingTypesNamed("the minutes of the Strategic Planning Session held on Saturday, ").size).toBe(0);
  });
});

describe("recordingSitting", () => {
  it.each([
    ["Special City Council Meeting December 18, 2023", MeetingType.Special],
    ["City Council Special Meeting - June 22, 2023", MeetingType.Special],
    ["Special Meeting-April 24, 2023", MeetingType.Special],
    ["Special City Council Meeting March 27, 2023 Part 2", MeetingType.Special],
    ["Planning Commission Meeting, Special Meeting: November 13, 2025", MeetingType.Special],
    ["City Council meeting - June 6, 2023 Continued", MeetingType.Regular],
    ["City Council Meeting May 4, 2021 Recess to Closed Session", MeetingType.Regular],
    ["Planning Commission Study Session/Regular Meeting February 16, 2022", MeetingType.Regular],
    ["City Council Meeting November 15, 2022 ***With Closed Captioning***", MeetingType.Regular],
  ])("reads %s as the %s sitting", (title, sitting) => {
    expect(recordingSitting(title)).toBe(sitting);
  });
});
