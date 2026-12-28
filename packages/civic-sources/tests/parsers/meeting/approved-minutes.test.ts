import { describe, expect, it } from "vitest";

import { AttachmentKind } from "../../../src/parsers/meeting-types/attachment-kind.js";
import {
  approvedMinutesOf,
  type ApprovedMinutesCandidate,
  type ApprovingMeeting,
  type MeetingAwaitingMinutes,
} from "../../../src/parsers/meeting/approved-minutes.js";
import { MeetingType } from "../../../src/parsers/meeting/meeting-type.js";
import { LoneMinutesReport } from "../../../src/parsers/meeting/minutes-by-date.js";

const COVER_MEMO = { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo };
const LONE_MINUTES = { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes };

const FV_JUNE_2 = "Receive and File the Draft Minutes of the June 2, 2026 Regular City Council Meeting";

function named(key: string): ApprovedMinutesCandidate {
  return { key, namedByApproval: true };
}

function unnamed(key: string): ApprovedMinutesCandidate {
  return { key, namedByApproval: false };
}

function awaitingMeeting(
  id: number,
  date: string,
  meetingType = MeetingType.Regular,
  soleSitting = meetingType !== MeetingType.ClosedSession && meetingType !== MeetingType.Cancelled,
): MeetingAwaitingMinutes {
  return { id, date, meetingType, soleSitting };
}

function approving(
  date: string,
  title: string,
  file: string,
  key: string,
  kind = AttachmentKind.Other,
  description: string | null = null,
  section: string | null = "CONSENT CALENDAR",
): ApprovingMeeting {
  return {
    date,
    items: [{ title, section, description, attachments: [{ url: key, title: file, attachmentType: kind }] }],
  };
}

describe("approvedMinutesOf", () => {
  const dates = new Set(["2026-05-19", "2026-06-02", "2026-06-16", "2026-07-14"]);

  it("gives a meeting the file a later meeting's approval names its date by, as Fountain Valley's 2026-06-02", () => {
    expect(
      approvedMinutesOf(
        [approving("2026-06-16", FV_JUNE_2, FV_JUNE_2, "245479")],
        [awaitingMeeting(55234, "2026-06-02")],
        dates,
        COVER_MEMO,
      ),
    ).toEqual(new Map([[55234, [named("245479")]]]));
  });

  it("puts the later approving meeting's file first, whichever order the meetings come in", () => {
    const draft = approving("2026-06-16", FV_JUNE_2, FV_JUNE_2, "draft");
    const corrected = approving("2026-07-14", FV_JUNE_2, FV_JUNE_2, "corrected");
    const awaiting = [awaitingMeeting(1, "2026-06-02")];
    expect(approvedMinutesOf([draft, corrected], awaiting, dates, COVER_MEMO)).toEqual(
      new Map([[1, [named("corrected"), named("draft")]]]),
    );
    expect(approvedMinutesOf([corrected, draft], awaiting, dates, COVER_MEMO)).toEqual(
      new Map([[1, [named("corrected"), named("draft")]]]),
    );
  });

  it("dates an approval writing no year by its approving meeting, as Fountain Valley's 2024-05-21 of the May 7th minutes", () => {
    const may7th = "Receive and File the Draft Minutes of the May 7th Regular City Council Meeting";
    expect(
      approvedMinutesOf(
        [approving("2024-05-21", may7th, may7th, "may-7")],
        [awaitingMeeting(1, "2023-05-07"), awaitingMeeting(2, "2024-05-07")],
        new Set(["2023-05-07", "2024-05-07", "2024-05-21"]),
        COVER_MEMO,
      ),
    ).toEqual(new Map([[2, [named("may-7")]]]));
  });

  it("refuses a date on or after the approving meeting, which no approval can record", () => {
    const sameDay = approving("2026-06-02", FV_JUNE_2, FV_JUNE_2, "same");
    const before = approving("2026-05-19", FV_JUNE_2, FV_JUNE_2, "before");
    expect(approvedMinutesOf([sameDay, before], [awaitingMeeting(1, "2026-06-02")], dates, COVER_MEMO)).toEqual(new Map());
  });

  it("leaves another body's items, sections and files out, as La Palma's Successor Agency beside the council", () => {
    const meeting: ApprovingMeeting = {
      date: "2026-10-06",
      items: [
        {
          title: "Approval of Successor Agency Minutes",
          section: "CONSENT CALENDAR",
          description: null,
          attachments: [{ url: "sa", title: "August 6, 2024, Minutes", attachmentType: AttachmentKind.Other }],
        },
        {
          title: "Approval of Minutes",
          section: "SUCCESSOR AGENCY",
          description: null,
          attachments: [{ url: "sa-sec", title: "August 6, 2024, Minutes", attachmentType: AttachmentKind.Other }],
        },
        {
          title: "Approval of Council Minutes",
          section: null,
          description: null,
          attachments: [
            { url: "memo", title: "Staff Report", attachmentType: AttachmentKind.StaffReport },
            { url: "sa-att", title: "August 6, 2024 Successor Agency Minutes", attachmentType: AttachmentKind.Other },
            { url: "council", title: "September 1, 2026 City Council Meeting Minutes", attachmentType: AttachmentKind.Other },
          ],
        },
      ],
    };
    const source = { minutesOtherBodyNames: ["Successor Agency"], loneMinutesReport: LoneMinutesReport.CoverMemo };
    const awaiting = [awaitingMeeting(6, "2024-08-06"), awaitingMeeting(7, "2026-09-01")];
    const held = new Set(["2024-08-06", "2026-09-01", "2026-10-06"]);
    expect(approvedMinutesOf([meeting], awaiting, held, source)).toEqual(new Map([[7, [named("council")]]]));
  });

  it("takes an unnamed lone staff report only where the body declares it, while offering minutes-named staff reports (J1)", () => {
    const unnamedReport = approving(
      "2026-10-06",
      "Approve Minutes of August 18, 2026",
      "AGENDA REPORT",
      "unnamed",
      AttachmentKind.StaffReport,
    );
    const held = new Set(["2026-08-18", "2026-10-06"]);
    expect(approvedMinutesOf([unnamedReport], [awaitingMeeting(3, "2026-08-18")], held, COVER_MEMO)).toEqual(new Map());
    expect(approvedMinutesOf([unnamedReport], [awaitingMeeting(3, "2026-08-18")], held, LONE_MINUTES)).toEqual(
      new Map([[3, [named("unnamed")]]]),
    );

    const placentia: ApprovingMeeting = {
      date: "2023-10-17",
      items: [{
        title: "Minutes City Council/Successor/ICDA/PPFA Special and Regular Meetings: September 27, 2022 Special Meeting",
        section: "CONSENT CALENDAR",
        description: null,
        attachments: [
          { url: "361304", title: "September 27, 2022 Special Meeting Minutes", attachmentType: AttachmentKind.StaffReport },
          { url: "plain-sr", title: "September 27, 2022 Special Meeting Minutes", attachmentType: AttachmentKind.Other },
        ],
      }],
    };
    expect(
      approvedMinutesOf(
        [placentia],
        [awaitingMeeting(49697, "2022-09-27", MeetingType.Special)],
        new Set(["2022-09-27", "2023-10-17"]),
        COVER_MEMO,
      ),
    ).toEqual(new Map([[49697, [named("plain-sr"), named("361304")]]]));
  });

  it("offers an untyped file to a closed session when its approval title names a closed session for that date (J2)", () => {
    const tustin: ApprovingMeeting = {
      date: "2022-12-06",
      items: [{
        title:
          "APPROVAL OF MINUTES - THE SPECIAL CLOSED SESSION MEETING OF THE CITY COUNCIL HELD ON NOVEMBER 10, 2022 " +
          "AND THE REGULAR MEETING OF THE CITY COUNCIL HELD ON NOVEMBER 15, 2022.",
        section: "CONSENT CALENDAR",
        description: null,
        attachments: [
          { url: "310504", title: "Minutes - November 10, 2022", attachmentType: AttachmentKind.Other },
          { url: "310505", title: "Minutes - November 15, 2022", attachmentType: AttachmentKind.Other },
        ],
      }],
    };
    const dateFirst = approving(
      "2022-12-06",
      "Approve November 10, 2022 Closed Session Minutes",
      "Minutes - November 10, 2022",
      "df-closed",
    );
    const held = new Set(["2022-11-10", "2022-11-15", "2022-12-06"]);
    expect(
      approvedMinutesOf(
        [tustin],
        [
          awaitingMeeting(48404, "2022-11-10", MeetingType.ClosedSession, false),
          awaitingMeeting(48405, "2022-11-15", MeetingType.ClosedSession, false),
        ],
        held,
        COVER_MEMO,
      ),
    ).toEqual(new Map([[48404, [named("310504")]]]));
    expect(
      approvedMinutesOf([dateFirst], [awaitingMeeting(48404, "2022-11-10", MeetingType.ClosedSession, false)], held, COVER_MEMO),
    ).toEqual(new Map([[48404, [named("df-closed")]]]));
  });

  it("offers a sole public sitting a non-closed-session file naming another sitting, but never on a multi-sitting day (J2b)", () => {
    const sb = approving(
      "2025-12-08",
      "Approval of the City Council Minutes",
      "A. Minutes - Special Meeting -SPS 11082025",
      "185601",
    );
    const held = new Set(["2025-11-08", "2025-12-08"]);
    expect(approvedMinutesOf([sb], [awaitingMeeting(56348, "2025-11-08", MeetingType.Regular, true)], held, COVER_MEMO)).toEqual(
      new Map([[56348, [named("185601")]]]),
    );
    expect(approvedMinutesOf([sb], [awaitingMeeting(56348, "2025-11-08", MeetingType.Regular, false)], held, COVER_MEMO)).toEqual(
      new Map(),
    );
  });

  it("offers every undated file from later approvals nearest first with namedByApproval false (J3)", () => {
    const bpSept26: ApprovingMeeting = {
      date: "2023-09-26",
      items: [{
        title: "APPROVAL OF MINUTES",
        section: "CONSENT CALENDAR",
        description: null,
        attachments: [
          { url: "274216", title: "Minutes to be provided.pdf", attachmentType: AttachmentKind.Other },
          { url: "354191", title: "Agenda Item No. 4A - Minutes.pdf", attachmentType: AttachmentKind.Other },
        ],
      }],
    };
    const bpOct10: ApprovingMeeting = {
      date: "2023-10-10",
      items: [{
        title: "APPROVAL OF MINUTES",
        section: "CONSENT CALENDAR",
        description: null,
        attachments: [{ url: "354190", title: "Agenda Item No. 4A - Minutes.pdf", attachmentType: AttachmentKind.Other }],
      }],
    };
    const heldBp = new Set(["2023-09-12", "2023-09-26", "2023-10-10"]);
    expect(approvedMinutesOf([bpOct10, bpSept26], [awaitingMeeting(52702, "2023-09-12")], heldBp, COVER_MEMO)).toEqual(
      new Map([[52702, [unnamed("274216"), unnamed("354191"), unnamed("354190")]]]),
    );

    const dp = approving(
      "2021-09-21",
      "Adjourned Regular Meeting Minutes 08/23/2",
      "Item 2 - Adjourned Regular Meeting Minutes 08/23/2 - 9/21/2021",
      "183125",
    );
    expect(
      approvedMinutesOf([dp], [awaitingMeeting(56223, "2021-08-23", MeetingType.Regular, false)], new Set(["2021-08-23", "2021-09-21"]), COVER_MEMO),
    ).toEqual(new Map([[56223, [unnamed("183125")]]]));
  });

  it("offers multi-date combined minutes files to every earlier meeting they name, after single-date matches (J4)", () => {
    const lw = approving(
      "2026-09-16",
      "City Council Minutes",
      "7.1 - City Council Minutes",
      "238811",
      AttachmentKind.Other,
      "Recommendation: Approve the City Council meeting minutes for the adjourned regular meeting on August 12, 2026 and the regular meeting on August 19, 2026.",
    );
    const heldLw = new Set(["2026-08-12", "2026-08-19", "2026-09-16"]);
    expect(
      approvedMinutesOf(
        [lw],
        [awaitingMeeting(51686, "2026-08-12", MeetingType.Adjourned), awaitingMeeting(51687, "2026-08-19", MeetingType.Regular)],
        heldLw,
        COVER_MEMO,
      ),
    ).toEqual(new Map([[51686, [named("238811")]], [51687, [named("238811")]]]));

    const la = approving(
      "2020-05-18",
      "Approval of Minutes (City Clerk)",
      "09A-Draft Minutes",
      "252378",
      AttachmentKind.Other,
      "Approve the City Council Regular Minutes of April 20, 2020 and the Adjourned Regular Minutes of May 4 and May 11, 2020.",
    );
    expect(
      approvedMinutesOf([la], [awaitingMeeting(51358, "2020-05-11")], new Set(["2020-04-20", "2020-05-04", "2020-05-11", "2020-05-18"]), COVER_MEMO),
    ).toEqual(new Map([[51358, [named("252378")]]]));
  });

  it("offers dated minutes under non-approval container items with namedByApproval false and joint council approvals with true (J5)", () => {
    const sc: ApprovingMeeting = {
      date: "2024-01-16",
      items: [
        {
          title: "Meeting Materials",
          section: null,
          description: null,
          attachments: [
            { url: "265498", title: "7A(1) - City Council Special and Regular Meeting Minutes 12.5.23.pdf", attachmentType: AttachmentKind.Document },
            { url: "265499", title: "7A(2) - City Council Special Meeting Minutes 12.18.23.pdf", attachmentType: AttachmentKind.Document },
            { url: "multi-nonappr", title: "Combined Minutes 12.5.23 and 12.18.23.pdf", attachmentType: AttachmentKind.StaffReport },
            { url: "undated-nonappr", title: "Draft Minutes.pdf", attachmentType: AttachmentKind.Document },
            { url: "res-nonappr", title: "Minutes Resolution 12.5.23.pdf", attachmentType: AttachmentKind.Resolution },
            { url: "plain-doc", title: "Agenda Packet 12.5.23.pdf", attachmentType: AttachmentKind.Document },
          ],
        },
        {
          title: "JOINT CITY COUNCIL - PLANNING COMMISSION MEETING MINUTES OF AUGUST 31, 2022.",
          section: "Commission/Committee Minutes",
          description: null,
          attachments: [
            { url: "61125", title: "8-31-2022 Joint City Council-Planning Commission Meeting Minutes.pdf", attachmentType: AttachmentKind.Document },
          ],
        },
      ],
    };
    const source = {
      minutesOtherBodyNames: ["Commission", "Committee", "Subcommittee", "Zoning Administrator"],
      loneMinutesReport: LoneMinutesReport.CoverMemo,
    };
    const held = new Set(["2022-08-31", "2023-12-05", "2023-12-18", "2024-01-16"]);
    expect(
      approvedMinutesOf(
        [sc],
        [
          awaitingMeeting(60065, "2022-08-31", MeetingType.StudySession),
          awaitingMeeting(48176, "2023-12-05", MeetingType.Regular),
          awaitingMeeting(48175, "2023-12-18", MeetingType.Regular),
        ],
        held,
        source,
      ),
    ).toEqual(
      new Map([
        [60065, [named("61125")]],
        [48176, [unnamed("265498"), unnamed("multi-nonappr")]],
        [48175, [unnamed("265499"), unnamed("multi-nonappr")]],
      ]),
    );
  });

  it("deduplicates a key appearing in both a named approval and an undated approval while keeping namedByApproval true", () => {
    const both: ApprovingMeeting = {
      date: "2026-06-16",
      items: [
        {
          title: FV_JUNE_2,
          section: "CONSENT CALENDAR",
          description: null,
          attachments: [{ url: "dup-key", title: FV_JUNE_2, attachmentType: AttachmentKind.Other }],
        },
        {
          title: "Approval of Minutes",
          section: "CONSENT CALENDAR",
          description: null,
          attachments: [{ url: "dup-key", title: "Draft Minutes", attachmentType: AttachmentKind.Other }],
        },
      ],
    };
    expect(approvedMinutesOf([both], [awaitingMeeting(1, "2026-06-02")], dates, COVER_MEMO)).toEqual(
      new Map([[1, [named("dup-key")]]]),
    );
  });

  it("reads Huntington Beach six-digit MMDDYY drafts and Mission Viejo agenda-prefixed names", () => {
    const hb = approving("2021-02-01", "Approve and Adopt Minutes", "Att #1 011921 rm DRAFT", "112245", AttachmentKind.Document);
    expect(
      approvedMinutesOf([hb], [awaitingMeeting(51065, "2021-01-19")], new Set(["2021-01-19", "2021-02-01"]), COVER_MEMO),
    ).toEqual(new Map([[51065, [named("112245")]]]));

    const mv: ApprovingMeeting = {
      date: "2026-03-24",
      items: [{
        title: "City Council Minutes",
        section: "CONSENT CALENDAR",
        description: null,
        attachments: [
          { url: "special", title: "City Council Regular 3/24/2026 CITY COUNCIL MINUTES M031026Special.pdf", attachmentType: AttachmentKind.Document },
          { url: "regular", title: "City Council Regular 3/24/2026 CITY COUNCIL MINUTES M031026.pdf", attachmentType: AttachmentKind.Document },
        ],
      }],
    };
    expect(
      approvedMinutesOf(
        [mv],
        [awaitingMeeting(49428, "2026-03-10", MeetingType.Regular, false), awaitingMeeting(49427, "2026-03-10", MeetingType.Special, false)],
        new Set(["2026-03-10", "2026-03-24"]),
        COVER_MEMO,
      ),
    ).toEqual(new Map([[49428, [named("regular")]], [49427, [named("special"), named("regular")]]]));
  });

  it("gives no file to a cancelled meeting, nor an untyped regular file to a closed session", () => {
    expect(
      approvedMinutesOf(
        [approving("2026-06-16", FV_JUNE_2, FV_JUNE_2, "245479")],
        [
          awaitingMeeting(1, "2026-06-02", MeetingType.ClosedSession, false),
          awaitingMeeting(2, "2026-06-02", MeetingType.Cancelled, false),
        ],
        dates,
        COVER_MEMO,
      ),
    ).toEqual(new Map());

    const closed = approving("2026-06-16", "Approval of Minutes", "A. Minutes - Closed Session 06022026", "cs");
    expect(
      approvedMinutesOf([closed], [awaitingMeeting(1, "2026-06-02", MeetingType.ClosedSession, false)], dates, COVER_MEMO),
    ).toEqual(new Map([[1, [named("cs")]]]));
  });
});
