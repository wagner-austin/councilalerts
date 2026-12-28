import {
  describe,
  expect,
  it,
} from "vitest";
import { projectOnBaseDetailToAgendaItem } from "../../../../../src/clients/onbase/agenda-items.js";
import {
  checkPrefixMatchedZeroMeetings,
  matchingPrefix,
  mergeMeetingSources,
  projectSearchPageMeetingToRaw,
} from "../../../../../src/parsers/meeting/onbase-structural/search-page.js";
import type { OnBaseSearchPageMeeting } from "../../../../../src/clients/onbase/search-page.js";
import type {
  OnBaseMeetingRaw,
} from "../../../../../src/parsers/meeting/onbase-structural/pure-helpers.js";

describe("mergeMeetingSources", () => {
  const makeMeeting = (date: string, id: number): OnBaseMeetingRaw => ({
    meetingId: id,
    agendaViewUrl: null,
    agendaDownloadUrl: `https://host/agenda-${String(id)}`,
    agendaFilename: null,
    minutesDownloadUrl: null,
    meetingName: "TEST",
    meetingTypeName: null, meetingDate: date,
  });

  it("SPA takes precedence for overlapping dates", () => {
    const spa = [makeMeeting("2024-08-14", 100)];
    const obpa = [makeMeeting("2024-08-14", -1), makeMeeting("2001-07-25", -2)];
    const merged = mergeMeetingSources(spa, obpa);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.meetingDate).toBe("2001-07-25");
    expect(merged[0]?.meetingId).toBe(-2);
    expect(merged[1]?.meetingDate).toBe("2024-08-14");
    expect(merged[1]?.meetingId).toBe(100);
  });

  it("returns SPA only when OBPA is empty", () => {
    const spa = [makeMeeting("2025-01-01", 1)];
    const merged = mergeMeetingSources(spa, []);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.meetingId).toBe(1);
  });

  it("returns OBPA only when SPA is empty", () => {
    const obpa = [makeMeeting("2001-01-01", -1)];
    const merged = mergeMeetingSources([], obpa);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.meetingId).toBe(-1);
  });

  it("sorts combined result by date ascending", () => {
    const spa = [makeMeeting("2025-06-01", 10)];
    const obpa = [makeMeeting("2001-01-01", -1), makeMeeting("2020-06-15", -2)];
    const merged = mergeMeetingSources(spa, obpa);
    expect(merged.map((m) => m.meetingDate)).toEqual([
      "2001-01-01",
      "2020-06-15",
      "2025-06-01",
    ]);
  });
});

describe("projectOnBaseDetailToAgendaItem", () => {
  it("projects a typed detail (with attachments) into a frozen ParsedAgendaItem", () => {
    const item = projectOnBaseDetailToAgendaItem(
      3,
      "PUBLIC HEARINGS",
      {
        itemId: 141017,
        title: "MINUTES 5-27-26",
        attachments: [
          {
            title: "5-27-26 ZA - MINUTES",
            url: "https://h/OnBaseAgendaOnlineZA/Documents/DownloadFile/5-27-26%20ZA%20-%20MINUTES.pdf?documentType=1&meetingId=5186&itemId=141017&publishId=51254&isSection=False&isAttachment=True",
            documentType: 1,
          },
        ],
      },
    );
    expect(item.number).toBe("3");
    expect(item.title).toBe("MINUTES 5-27-26");
    expect(item.section).toBe("PUBLIC HEARINGS");
    expect(item.attachments).toHaveLength(1);
    expect(item.attachments[0]?.title).toBe("5-27-26 ZA - MINUTES");
    expect(item.attachments[0]?.url).toContain("isAttachment=True");
    expect(item.attachments[0]?.attachmentType).toBe("other");
  });

  it("delegates attachment classification to the shared neutral policy owner", () => {
    const attachment = (title: string): {
      readonly title: string;
      readonly url: string;
      readonly documentType: 1;
    } => ({
      title,
      url: `https://h/OnBaseAgendaOnline/Documents/DownloadFile/${encodeURIComponent(title)}.pdf?documentType=1&isAttachment=True`,
      documentType: 1,
    });
    const item = projectOnBaseDetailToAgendaItem(5, null, {
      itemId: 7,
      title: "MID-YEAR BUDGET REVIEW FOR FY 2025-26",
      attachments: [

        attachment("Agenda Report - MID-YEAR BUDGET REVIEW FOR FY 2025-26"),

        attachment("ZA 26-05 Staff Report"),

        attachment("CITY COUNCIL 2/10/2026 MID-YEAR BUDGET REVIEW Exhibit C"),
        attachment("Resolution No. 26-10"),
      ],
    });
    expect(item.attachments.map((a) => a.attachmentType)).toEqual([
      "staff_report",
      "staff_report",
      "other",
      "resolution",
    ]);
  });

  it("projects a typed detail (no attachments) with an empty array — section: null branch", () => {
    const item = projectOnBaseDetailToAgendaItem(
      1,
      null,
      { itemId: 999, title: "CALL TO ORDER", attachments: [] },
    );
    expect(item.section).toBe(null);
    expect(item.attachments).toHaveLength(0);
  });
});

describe("projectSearchPageMeetingToRaw", () => {
  it("maps a typed search-page meeting to the raw shape with all URL fields populated", () => {
    const raw = projectSearchPageMeetingToRaw(
      {
        id: 5186,
        name: "ZONING ADMINISTRATOR REGULAR MEETING",
        meetingTypeName: "ZONING ADMINISTRATOR REGULAR",
        time: "2026-06-10T13:30:00-07:00",
        isAgendaAvailable: true,
        isMinutesAvailable: true,
        agendaUniqueName: "ZA_5186_Agenda_6_10_2026_1_30_00_PM",
        minutesUniqueName: "ZA_5186_Minutes_6_10_2026_1_30_00_PM",
        latestDocumentType: 1,
      },
      "https://records.cityofirvine.org",
      "ZA",
    );
    expect(raw.meetingId).toBe(5186);
    expect(raw.meetingDate).toBe("2026-06-10");
    expect(raw.meetingName).toBe("ZONING ADMINISTRATOR REGULAR MEETING");
    expect(raw.agendaViewUrl).toBe(
      "https://records.cityofirvine.org/OnBaseAgendaOnlineZA/Meetings/ViewMeeting?id=5186&doctype=1",
    );

    expect(raw.agendaDownloadUrl).toBe(
      "https://records.cityofirvine.org/OnBaseAgendaOnlineZA/Documents/DownloadFileBytes/ZA_5186_Agenda_6_10_2026_1_30_00_PM?documentType=1&meetingId=5186",
    );
    expect(raw.agendaFilename).toBe("ZA_5186_Agenda_6_10_2026_1_30_00_PM.pdf");
    expect(raw.minutesDownloadUrl).toBe(
      "https://records.cityofirvine.org/OnBaseAgendaOnlineZA/Documents/DownloadFileBytes/ZA_5186_Minutes_6_10_2026_1_30_00_PM?documentType=2&meetingId=5186",
    );
  });

  it("returns null URL fields when the meeting has no published agenda/minutes", () => {
    const raw = projectSearchPageMeetingToRaw(
      {
        id: 9000,
        name: "FUTURE MEETING",
        meetingTypeName: "ZONING ADMINISTRATOR REGULAR",
        time: "2099-01-01T13:30:00-07:00",
        isAgendaAvailable: false,
        isMinutesAvailable: false,
        agendaUniqueName: "",
        minutesUniqueName: "",
        latestDocumentType: 1,
      },
      "https://h",
      "ZA",
    );
    expect(raw.agendaViewUrl).toBe(null);
    expect(raw.agendaDownloadUrl).toBe(null);
    expect(raw.agendaFilename).toBe(null);
    expect(raw.minutesDownloadUrl).toBe(null);
    expect(raw.meetingDate).toBe("2099-01-01");
  });

  it("pins the agendaView URL's doctype to 1 even when latestDocumentType is 2", () => {

    const raw = projectSearchPageMeetingToRaw(
      {
        id: 5170,
        name: "X",
        meetingTypeName: "Y",
        time: "2026-05-27T13:30:00-07:00",
        isAgendaAvailable: true,
        isMinutesAvailable: true,
        agendaUniqueName: "A",
        minutesUniqueName: "M",
        latestDocumentType: 2,
      },
      "https://h",
      "ZA",
    );
    expect(raw.agendaViewUrl).toBe(
      "https://h/OnBaseAgendaOnlineZA/Meetings/ViewMeeting?id=5170&doctype=1",
    );
    expect(raw.minutesDownloadUrl).toBe(
      "https://h/OnBaseAgendaOnlineZA/Documents/DownloadFileBytes/M?documentType=2&meetingId=5170",
    );
  });

  it("throws on contract drift when the server's Time field omits the T separator", () => {
    expect(() =>
      projectSearchPageMeetingToRaw(
        {
          id: 1,
          name: "X",
          meetingTypeName: "Y",
          time: "2026-06-10",
          isAgendaAvailable: false,
          isMinutesAvailable: false,
          agendaUniqueName: "",
          minutesUniqueName: "",
          latestDocumentType: 1,
        },
        "https://h",
        "ZA",
      ),
    ).toThrow(/missing the 'T' separator/);
  });
});

describe("checkPrefixMatchedZeroMeetings", () => {
  const makeMeeting = (
    meetingTypeName: string,
  ): OnBaseSearchPageMeeting => ({
    id: 1,
    name: "X",
    meetingTypeName,
    time: "2026-01-01T00:00:00-08:00",
    isAgendaAvailable: false,
    isMinutesAvailable: false,
    agendaUniqueName: "",
    minutesUniqueName: "",
    latestDocumentType: 1,
  });

  it("returns null when upstream has 0 meetings (no warning when there's nothing to filter)", () => {
    const msg = checkPrefixMatchedZeroMeetings(["IAC"], "IAC", [], []);
    expect(msg).toBe(null);
  });

  it("returns null when every declared prefix matches at least one meeting", () => {
    const upstream = [makeMeeting("IAC REGULAR"), makeMeeting("OTHER")];
    const survivor = upstream[0];
    if (survivor === undefined) throw new Error("seeded upstream[0]");
    const filtered = [survivor];
    const msg = checkPrefixMatchedZeroMeetings(
      ["IAC"],
      "IAC",
      upstream,
      filtered,
    );
    expect(msg).toBe(null);
  });

  it("returns a diagnostic message naming the configured prefixes when 0 of N>0 survived", () => {
    const upstream = [makeMeeting("ZA REGULAR"), makeMeeting("SC REGULAR")];
    const msg = checkPrefixMatchedZeroMeetings(["IAC"], "IAC", upstream, []);
    if (msg === null) throw new Error("expected non-null warning");
    expect(msg).toContain("meetingTypeNamePrefixes=[\"IAC\"]");
    expect(msg).toContain("ZA REGULAR");
    expect(msg).toContain("SC REGULAR");
  });

  it("warns when ONE declared prefix goes dead even though others still match", () => {

    const upstream = [
      makeMeeting("COMMUNITY & LIBRARY SERVICES COMMISSION REGULAR"),
      makeMeeting("COMMUNITY ALLIANCE FUND REGULAR"),
    ];
    const survivor = upstream[0];
    if (survivor === undefined) throw new Error("seeded upstream[0]");
    const msg = checkPrefixMatchedZeroMeetings(
      ["COMMUNITY & LIBRARY SERVICES COMMISSION", "COMMUNITY SERVICES COMMISSION"],
      "CSC",
      upstream,
      [survivor],
    );
    if (msg === null) throw new Error("expected non-null warning");
    expect(msg).toContain("[\"COMMUNITY SERVICES COMMISSION\"]");
    expect(msg).toContain("though other declared prefixes did match");
  });

  it("matchingPrefix returns the entry that matched, and never annexes a neighbouring body", () => {

    const prefixes = [
      "COMMUNITY & LIBRARY SERVICES COMMISSION",
      "COMMUNITY SERVICES COMMISSION",
    ];
    expect(
      matchingPrefix("COMMUNITY & LIBRARY SERVICES COMMISSION REGULAR", prefixes),
    ).toBe("COMMUNITY & LIBRARY SERVICES COMMISSION");
    expect(
      matchingPrefix("COMMUNITY SERVICES COMMISSION SPECIAL MEETING", prefixes),
    ).toBe("COMMUNITY SERVICES COMMISSION");
    expect(matchingPrefix("COMMUNITY ALLIANCE FUND REGULAR MEETING", prefixes))
      .toBe(undefined);
  });
});
