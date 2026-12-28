import { describe, expect, it } from "vitest";

import type { ParsedAgendaItem } from "../../../src/parsers/meeting-types/agenda-item.js";
import { AttachmentKind } from "../../../src/parsers/meeting-types/attachment-kind.js";
import { MeetingType } from "../../../src/parsers/meeting/meeting-type.js";
import {
  buildMinutesFilesByDate,
  fileDates,
  minutesApprovalsOfItems,
  minutesApprovalsOfParsedItems,
  minutesDates,
  minutesUrlForSession,
  NO_MINUTES_APPROVAL_DECLARATIONS,
  plainMinutesFiles,
  type MinutesApprovalFile,
} from "../../../src/parsers/meeting/minutes-by-date.js";

const url = (n: number): string => `https://sealbeach.primegov.com/meeting/attachment/${String(n)}.pdf`;
const santaAna = (n: number): string => `https://santa-ana.primegov.com/meeting/attachment/${String(n)}.pdf`;
const cypress = (name: string): string => `https://public.destinyhosted.com/cypredocs/2026/CCREG/20260922_382/3054_${name}.pdf`;

describe("plainMinutesFiles", () => {
  it("offers only a plain document, known to hold minutes when its name says so (Seal Beach 2025-04-28)", () => {
    expect(
      plainMinutesFiles([
        { name: "Staff Report  - Minutes", url: url(10022), kind: AttachmentKind.StaffReport },
        { name: "A. Minutes - Closed Session", url: url(10033), kind: AttachmentKind.Other },
        { name: "B. Minutes - Regular Meeting", url: url(10034), kind: AttachmentKind.Document },

        { name: "Resolution 7600", url: url(2), kind: AttachmentKind.Resolution },
        { name: "Letter, April 14, 2025", url: url(3), kind: AttachmentKind.Correspondence },
        { name: "Attachment A", url: url(4), kind: AttachmentKind.Other },
      ]),
    ).toEqual([
      { name: "A. Minutes - Closed Session", url: url(10033), holdsMinutes: true },
      { name: "B. Minutes - Regular Meeting", url: url(10034), holdsMinutes: true },
      { name: "Attachment A", url: url(4), holdsMinutes: false },
    ]);
  });

  it("reads minutes as a word between underscores, and not inside a longer word (Laguna Hills 2026-09-22)", () => {

    const civicclerk = "https://lagunahillsca.api.civicclerk.com/v1/Meetings/GetAttachmentFile(fileId=2248)";
    expect(
      plainMinutesFiles([
        { name: "20260808_CCPA_Minutes_Draft_2", url: civicclerk, kind: AttachmentKind.Other },
        { name: "MinutesDraft_2", url: url(5), kind: AttachmentKind.Other },
        { name: "Draft_2_Minutes2", url: url(6), kind: AttachmentKind.Other },
      ]),
    ).toEqual([
      { name: "20260808_CCPA_Minutes_Draft_2", url: civicclerk, holdsMinutes: true },
      { name: "MinutesDraft_2", url: url(5), holdsMinutes: false },
      { name: "Draft_2_Minutes2", url: url(6), holdsMinutes: false },
    ]);
  });
});

describe("buildMinutesFilesByDate", () => {
  it("does not attach explicitly dated ordinal minutes to a later year's meeting", () => {
    const file = { name: "Minutes of April 7th, 2020", url: url(1), holdsMinutes: true };
    const approval = { title: "Approve minutes April 21, 2026", files: [file] };
    expect([...buildMinutesFilesByDate([approval], new Set(["2020-04-07", "2026-04-07"]), "2026-04-21")])
      .toEqual([["2020-04-07", [file]]]);
    expect([...buildMinutesFilesByDate([approval], new Set(["2026-04-07"]), "2026-04-21")]).toEqual([]);
  });

  it("reads Brea's recorded date past an approval-date filename prefix", () => {

    const file = {
      name: "09-15-2020 - CC Report 22 - August 18,2020 City Council Regular Meeting Minutes Approval",
      url: "https://portal.laserfiche.com/Portal/DocView.aspx?id=134909&repo=r-7237a073",
      holdsMinutes: true,
    };
    const approval = { title: "August 18,2020 City Council Regular Meeting Minutes Approval", files: [file] };

    expect([...buildMinutesFilesByDate([approval], new Set(["2020-08-18"]), "2020-09-15")])
      .toEqual([["2020-08-18", [file]]]);
  });

  it("dates a draft by its minutes code over the approving day its name writes in full (Mission Viejo 2022-06-14)", () => {

    const file = { name: "CITY COUNCIL 6/14/2022 CITY COUNCIL MINUTES M052422.docx", url: url(20), holdsMinutes: true };
    const approval = { title: "City Council Minutes", files: [file] };
    expect([...buildMinutesFilesByDate([approval], new Set(["2022-05-24", "2022-06-14"]), null)]).toEqual([["2022-05-24", [file]]]);
    expect([...buildMinutesFilesByDate([approval], new Set(["2022-05-24"]), "2022-06-14")]).toEqual([["2022-05-24", [file]]]);
  });

  it("keeps every file of a date, in order (Seal Beach 2025-03-24's approval of the March 10 minutes)", () => {
    const title =
      "Approval of the City Council Minutes - That the City Council approve the minutes of the Closed Session, " +
      "Water/Sewer Rate Financial Study Session, and Regular City Council meetings held on March 10, 2025.";
    const closed = { name: "A. Minutes - Closed Session 03102025", url: url(9967), holdsMinutes: true };
    const study = { name: "B. Minutes - Water Sewer Study Session", url: url(9968), holdsMinutes: true };
    const regular = { name: "C. Regular Meeting Minutes", url: url(9969), holdsMinutes: true };
    const out = buildMinutesFilesByDate([{ title, files: [closed, study, regular] }], new Set(["2025-03-10", "2025-03-24"]), null);
    expect([...out]).toEqual([["2025-03-10", [closed, study, regular]]]);
  });

  it("dates an undated file from the title only when it is known to hold minutes (Santa Ana 2020-02-04, item 10A)", () => {
    const title = "10A. MINUTES FROM THE REGULAR MEETING OF JANUARY 21, 2020 {Strategic Plan No. 5, 1} – Clerk of the Council Office";
    const dates = new Set(["2020-01-21", "2020-02-04"]);
    const report = { name: "STAFF REPORT", url: santaAna(7468), holdsMinutes: true };
    expect([...buildMinutesFilesByDate([{ title, files: [report] }], dates, null)]).toEqual([["2020-01-21", [report]]]);
    expect(buildMinutesFilesByDate([{ title, files: [{ ...report, holdsMinutes: false }] }], dates, null).size).toBe(0);
  });

  it("joins no file whose dates name no meeting, or more than one", () => {
    const out = buildMinutesFilesByDate(
      [
        {
          title: "Approval of the January 30, 2024 and the February 12, 2024 City Council Minutes",
          files: [

            { name: "Minutes", url: url(1), holdsMinutes: true },

            { name: "Minutes 01312024", url: url(2), holdsMinutes: true },
          ],
        },
      ],
      new Set(["2024-01-30", "2024-02-12"]),
      null,
    );
    expect(out.size).toBe(0);
  });

  it("dates a month-and-day name in the one year its title names, whether or not it says minutes (Cypress 2026-05-26)", () => {
    const title =
      "Approve the Minutes of the Special Meeting of March 24, 2026, and the Regular Meetings of March 24, 2026 and April 28, 2026";
    const special = { name: "March 24 - Special", url: cypress("a"), holdsMinutes: false };
    const regular = { name: "March 24 - Regular", url: cypress("b"), holdsMinutes: false };
    const april = { name: "April 28 - Regular", url: cypress("c"), holdsMinutes: false };
    const out = buildMinutesFilesByDate([{ title, files: [special, regular, april] }], new Set(["2026-03-24", "2026-04-28", "2026-05-26"]), "2026-05-26");
    expect([...out]).toEqual([
      ["2026-03-24", [special, regular]],
      ["2026-04-28", [april]],
    ]);
  });

  const history = (name: string, id: string): MinutesApprovalFile => ({
    name,
    url: `https://sealbeach.primegov.com/api/compilemeetingattachmenthistory/historyattachment/?historyId=${id}`,
    holdsMinutes: true,
  });

  it("gives an undated file naming a session the date whose phrase names it (Seal Beach 2025-05-27)", () => {
    const title =
      "Approval of the City Council Minutes - That the City Council approve the minutes of the Special Meeting of the " +
      "City Council Operating Budget Workshop on May 6, 2025, the Special Meeting of the City Council Capital " +
      "Improvement Program Budget & 5 Year Financial Forecast Workshop on May 8, 2025, and the Closed Session and " +
      "Regular City Council meetings held on May 12, 2025.";
    const budget = history("A. Minutes - BW 05062025", "03a69883-8057-4444-936b-aacc19494d71");
    const capital = history("B. Minutes - BW CIP 05082025", "756039c8-b90c-4252-9a87-160a9a380748");
    const closed = history("C. Minutes - Closed Session", "30a8f205-6c6e-4c0a-8915-1d14bd1345c9");
    const regular = history("D. Minutes - Regular Meeting", "d9a4408a-b090-4038-87b4-dfe798a57f11");
    const out = buildMinutesFilesByDate(
      [{ title, files: [budget, capital, closed, regular] }],
      new Set(["2025-05-06", "2025-05-08", "2025-05-12", "2025-05-27"]),
      null,
    );
    expect([...out]).toEqual([
      ["2025-05-06", [budget]],
      ["2025-05-08", [capital]],
      ["2025-05-12", [closed, regular]],
    ]);
    expect(minutesUrlForSession(out, "2025-05-12", MeetingType.ClosedSession)).toBe(closed.url);
    expect(minutesUrlForSession(out, "2025-05-12", MeetingType.Regular)).toBe(regular.url);
  });

  it("joins no undated file whose session two phrases name (Seal Beach 2026-09-14's closed sessions)", () => {
    const title =
      "Approval of the City Council Minutes - That the City Council approve the minutes of the Closed Session and " +
      "Regular City Council Meetings held on August 10, 2026 and the Special Closed Session and Special City Council " +
      "Meeting held on August 19, 2026.";
    const closed = history("A. Minutes - Closed Session", "98ddbfda-0a5a-446f-aa6a-624aed8a3335");
    const regular = history("B. Minutes - Regular Meeting", "8df18b6c-56e0-487f-8f25-3577fd964078");
    const special = history("C. Minutes - Special Meeting", "2529ab11-e71a-4a48-8a5d-02f9e929a561");
    const specialClosed = history("D. Minutes - Special Closed Session", "65e67e31-b893-439c-9869-38955f18457b");
    const out = buildMinutesFilesByDate(
      [{ title, files: [closed, regular, special, specialClosed] }],
      new Set(["2026-08-10", "2026-08-19", "2026-09-14"]),
      null,
    );
    expect([...out]).toEqual([
      ["2026-08-10", [regular]],
      ["2026-08-19", [special]],
    ]);
  });

  it("joins an undated file naming a session no phrase names to none of several dates, and one on a date-first title neither", () => {
    const dates = new Set(["2026-05-05", "2026-05-07"]);
    const study = { name: "Minutes - Study Session", url: url(5), holdsMinutes: true };
    const regular = { name: "Minutes - Regular Meeting", url: url(6), holdsMinutes: true };

    const sessionFirst = "Approve the minutes of the Regular Meeting held on May 5, 2026 and the Special Meeting held on May 7, 2026";
    const dateFirst = "Approve the May 5, 2026 Regular Meeting and May 7, 2026 Special Meeting minutes";
    expect(buildMinutesFilesByDate([{ title: sessionFirst, files: [study] }], dates, null).size).toBe(0);
    expect(buildMinutesFilesByDate([{ title: dateFirst, files: [regular] }], dates, null).size).toBe(0);
    expect([...buildMinutesFilesByDate([{ title: sessionFirst, files: [regular] }], dates, null)]).toEqual([["2026-05-05", [regular]]]);
  });

  it("dates a month and day written with no year as the last such day before the approving meeting (Fountain Valley 2024-05-21)", () => {

    const title = "Receive and File the Draft Minutes of the May 7th Regular City Council Meeting";
    const span = { name: title, url: "mtg_attachments:may-7", holdsMinutes: true };
    const dates = new Set(["2023-05-07", "2024-05-07", "2024-05-21"]);
    expect([...buildMinutesFilesByDate([{ title, files: [span] }], dates, "2024-05-21")]).toEqual([["2024-05-07", [span]]]);

    expect(buildMinutesFilesByDate([{ title, files: [span] }], dates, null).size).toBe(0);
  });

  it("dates an undated minutes file by its yearless title before the approving meeting, and a non-minutes file not at all", () => {

    const title = "Receive and File the Minutes of the December 1, 202 Regular City Council Meeting";
    const minutes = { name: "Draft Minutes", url: "mtg_attachments:december-1", holdsMinutes: true };
    const dates = new Set(["2019-12-01", "2020-12-01", "2020-12-15"]);
    expect([...buildMinutesFilesByDate([{ title, files: [minutes] }], dates, "2020-12-15")]).toEqual([["2020-12-01", [minutes]]]);
    expect(buildMinutesFilesByDate([{ title, files: [{ ...minutes, holdsMinutes: false }] }], dates, "2020-12-15").size).toBe(0);
    expect(buildMinutesFilesByDate([{ title, files: [minutes] }], dates, null).size).toBe(0);
  });

  it("reads bare six-digit MMDDYY dates when no explicit date is present and combines yearless title dates (Huntington Beach & Los Alamitos)", () => {
    const hb = { name: "Att #1 011921 rm DRAFT", url: url(70), holdsMinutes: false };
    expect(fileDates(hb, "Approve and Adopt Minutes", "2021-02-01")).toEqual(["2021-01-19"]);
    const la = { name: "09A-Draft Minutes", url: url(71), holdsMinutes: true };
    const laTitle =
      "Approval of Minutes (City Clerk) Approve the City Council Regular Minutes of April 20, 2020 and the Adjourned Regular Minutes of May 4 and May 11, 2020.";
    expect(minutesDates(la, laTitle, new Set(["2020-04-20", "2020-05-04", "2020-05-11"]), "2020-05-18")).toEqual([
      "2020-04-20",
      "2020-05-11",
      "2020-05-04",
    ]);
  });
});

describe("minutesApprovalsOfItems", () => {

  function item(title: string, section: string | null, files: readonly [string, AttachmentKind][]): ParsedAgendaItem {
    return {
      number: "1.",
      title,
      section,
      action: null,
      description: null,
      attachments: files.map(([name, kind]) => ({
        url: cypress(name.replaceAll(" ", "%20")),
        title: name,
        attachmentType: kind,
        content: null,
        vaultDocId: null,
        pages: null,
        downloadAccess: { kind: "open" },
      })),
    };
  }

  it("reads an approval's plain files, and none from an item whose title names no minutes (Cypress 2026-09-22)", () => {
    const approval = item(
      "Approve Minutes of the August 25, 2026, City Council Workshop, the August 25, 2026, Regular City Council Meeting and August 26, 2026, Strategic Planning Meeting",
      "CONSENT CALENDAR",
      [
        ["Minutes 8.25.2026 Workshop", AttachmentKind.Other],
        ["Minutes 8.25.26", AttachmentKind.Other],
        ["Minutes 8.26.2026 Strategic Planning", AttachmentKind.Other],
      ],
    );
    const report = item("Quarterly Financial Report", "CONSENT CALENDAR", [["Quarterly Financial Report", AttachmentKind.Other]]);
    expect(minutesApprovalsOfItems([report, approval], NO_MINUTES_APPROVAL_DECLARATIONS)).toEqual([
      {
        title: approval.title,
        files: [
          { name: "Minutes 8.25.2026 Workshop", url: cypress("Minutes%208.25.2026%20Workshop"), holdsMinutes: true },
          { name: "Minutes 8.25.26", url: cypress("Minutes%208.25.26"), holdsMinutes: true },
          { name: "Minutes 8.26.2026 Strategic Planning", url: cypress("Minutes%208.26.2026%20Strategic%20Planning"), holdsMinutes: true },
        ],
      },
    ]);
  });

  it("reads an approval that stands under no section, and none whose section names another body", () => {
    const declared = { ...NO_MINUTES_APPROVAL_DECLARATIONS, otherBodyNames: ["Housing Authority"] };
    const files: readonly [string, AttachmentKind][] = [["Minutes 8.25.26", AttachmentKind.Other]];
    const title = "Approve Minutes of the August 25, 2026, Regular City Council Meeting";
    expect(minutesApprovalsOfItems([item(title, null, files), item(title, "HOUSING AUTHORITY", files)], declared)).toEqual([
      { title, files: [{ name: "Minutes 8.25.26", url: cypress("Minutes%208.25.26"), holdsMinutes: true }] },
    ]);
  });

  it("reads no approval from an item that mentions minutes in passing (Cypress 2021-03-29)", () => {

    const workshop = item(
      "Housing Element Update 2021-2029 - Strategies to Meet the City's Regional Housing Needs Assessment (RHNA) Workshop Program " +
        "Staff presentation City Council comments and questions of staff Community input and public comment on Housing Element Update " +
        "(limited to three minutes per speaker)",
      "WORKSHOP",
      [],
    );
    expect(minutesApprovalsOfItems([workshop], NO_MINUTES_APPROVAL_DECLARATIONS)).toEqual([{ title: workshop.title, files: [] }]);
    expect(buildMinutesFilesByDate(minutesApprovalsOfItems([workshop], NO_MINUTES_APPROVAL_DECLARATIONS), new Set(["2021-03-29"]), null).size).toBe(0);
  });

  it("leaves a packet span out of a join by URL, which would give its meeting the whole packet (Garden Grove 2023-10-24)", () => {

    const packet = "https://agendasuite.org/iip/gardengrove/file/getfile/6787";
    const own = item("Receive and file minutes from the meeting held on October 10, 2023.", "CONSENT ITEMS", [
      ["Minutes - October 10, 2023", AttachmentKind.Document],
    ]);
    const [file] = own.attachments;
    if (file === undefined) throw new Error("the item's file");
    const span = { ...own, attachments: [{ ...file, url: packet, pages: { first: 191, last: 203 } }] };
    expect(minutesApprovalsOfParsedItems([span, own], NO_MINUTES_APPROVAL_DECLARATIONS)).toEqual([
      { title: own.title, files: [] },
      { title: own.title, files: [{ name: "Minutes - October 10, 2023", url: file.url, holdsMinutes: true }] },
    ]);
  });

  it("dates an underscored minutes file by its approval's title (Laguna Hills 2026-09-22, item 2)", () => {

    const approval = item("Approval of the Minutes for the September 8, 2026, Regular Meeting", "Consent Calendar", [
      ["20260808_CCPA_Minutes_Draft_2", AttachmentKind.Other],
    ]);
    const approvals = minutesApprovalsOfItems([approval], NO_MINUTES_APPROVAL_DECLARATIONS);
    expect([...buildMinutesFilesByDate(approvals, new Set(["2026-08-25", "2026-09-08", "2026-09-22"]), "2026-09-22")]).toEqual([
      ["2026-09-08", [{ name: "20260808_CCPA_Minutes_Draft_2", url: cypress("20260808_CCPA_Minutes_Draft_2"), holdsMinutes: true }]],
    ]);
  });

  it("reads an approval and its file however they spell minutes (Brea 2023-12-19, Mission Viejo 2022-09-13, Dana Point 2024-09-17)", () => {

    const brea = item("December 5, 2023 City Council Regular Meeting Mintues", "CONSENT CALENDAR", [["12-05-2023- Draft Minutes.pdf", AttachmentKind.Other]]);
    const missionViejo = item("City Council Minues", "CONSENT CALENDAR", [["CITY COUNCIL 9/13/2022 CITY COUNCIL MINUES M082322.docx", AttachmentKind.Document]]);
    const danaPoint = item("CC Mintues 090324", "CONSENT CALENDAR", [["02. CC Mintues 090324 - 9/17/2024", AttachmentKind.Other]]);
    expect(minutesApprovalsOfItems([brea, missionViejo, danaPoint], NO_MINUTES_APPROVAL_DECLARATIONS).map((a) => [a.title, a.files.map((f) => f.holdsMinutes)])).toEqual([
      [brea.title, [true]],
      [missionViejo.title, [true]],
      [danaPoint.title, [true]],
    ]);
    expect(minutesApprovalsOfItems([item("Minute Order 22-14", "CONSENT CALENDAR", [])], NO_MINUTES_APPROVAL_DECLARATIONS)).toEqual([]);
    expect(plainMinutesFiles([{ name: "Report - 2", url: url(7), kind: AttachmentKind.Other }])).toEqual([{ name: "Report - 2", url: url(7), holdsMinutes: false }]);
  });

  it("reads a lone staff report as the minutes only where the body declares it", () => {
    const lone = item("Approve Minutes - Meeting of January 13, 2020", "CONSENT CALENDAR", [["STAFF REPORT", AttachmentKind.StaffReport]]);
    expect(minutesApprovalsOfItems([lone], NO_MINUTES_APPROVAL_DECLARATIONS)).toEqual([{ title: lone.title, files: [] }]);
    expect(minutesApprovalsOfItems([lone], { otherBodyNames: [], loneStaffReportHoldsMinutes: true })).toEqual([
      { title: lone.title, files: [{ name: "STAFF REPORT", url: cypress("STAFF%20REPORT"), holdsMinutes: true }] },
    ]);
  });
});

describe("minutesUrlForSession", () => {
  it("gives a day's workshop and regular meeting each the file naming it (Cypress 2026-08-25)", () => {
    const workshop = { name: "Minutes 8.25.2026 Workshop", url: cypress("w"), holdsMinutes: true };
    const council = { name: "Minutes 8.25.26", url: cypress("c"), holdsMinutes: true };
    const joined = buildMinutesFilesByDate(
      [{ title: "Approve Minutes of the August 25, 2026, City Council Workshop, the August 25, 2026, Regular City Council Meeting", files: [workshop, council] }],
      new Set(["2026-08-25"]),
      null,
    );
    expect([
      minutesUrlForSession(joined, "2026-08-25", MeetingType.StudySession),
      minutesUrlForSession(joined, "2026-08-25", MeetingType.Regular),
      minutesUrlForSession(joined, "2026-08-25", MeetingType.ClosedSession),
      minutesUrlForSession(joined, "2026-08-25", MeetingType.Cancelled),
      minutesUrlForSession(joined, "2026-08-26", MeetingType.Regular),
    ]).toEqual([cypress("w"), cypress("c"), null, null, null]);
  });
});

describe("buildMinutesFilesByDate with no approving meeting (a Legistar matter's files)", () => {
  it("keeps each date's files in the order given, for each session to take its own (Seal Beach 2024-11-26's approval)", () => {
    const out = buildMinutesFilesByDate(
      [
        {
          title: "Approval of the City Council Minutes",
          files: [
            { name: "A. Minutes - Closed Session, November 12, 2024", url: url(9678), holdsMinutes: true },
            { name: "B. Minutes - Regular Session, November 12, 2024", url: url(9679), holdsMinutes: true },
            { name: "C. Minutes - Special Closed Session, November 26, 2024", url: url(9680), holdsMinutes: true },
          ],
        },
      ],
      new Set(["2024-11-12", "2024-11-26"]),
      null,
    );
    expect([...out].map(([date, files]) => [date, files.map((file) => file.url)])).toEqual([
      ["2024-11-12", [url(9678), url(9679)]],
      ["2024-11-26", [url(9680)]],
    ]);
    expect([
      minutesUrlForSession(out, "2024-11-12", MeetingType.ClosedSession),
      minutesUrlForSession(out, "2024-11-12", MeetingType.Regular),
    ]).toEqual([url(9678), url(9679)]);
  });

  it("dates an undated minutes file from its approval's title (Santa Ana 2020-01-21, item 10B)", () => {
    const out = buildMinutesFilesByDate(
      [
        {
          title: "10B. MINUTES FROM THE REGULAR MEETING OF DECEMBER 3, 2019 {Strategic Plan No. 5, 1} – Clerk of the Council Office",
          files: plainMinutesFiles([{ name: "Draft Regular Minutes", url: santaAna(7505), kind: AttachmentKind.Other }]),
        },
      ],
      new Set(["2019-12-03", "2020-01-21"]),
      null,
    );
    expect([...out].map(([date, files]) => [date, files.map((file) => file.url)])).toEqual([["2019-12-03", [santaAna(7505)]]]);
  });

  it("joins nothing from no approvals", () => {
    expect(buildMinutesFilesByDate([], new Set(["2024-10-28"]), null).size).toBe(0);
  });
});
