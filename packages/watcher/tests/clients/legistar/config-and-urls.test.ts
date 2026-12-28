import {
  describe,
  expect,
  it,
} from "vitest";
import {
  buildEventRecordingUrl as buildLegistarEventRecordingUrl,
} from "../../../src/clients/legistar/recording-url.js";
import { legistarGatewayMatterId } from "../../../src/clients/legistar/gateway-matter.js";
import { parseLegistarSourceConfig } from "@councilalerts/civic-sources";

describe("parseLegistarSourceConfig", () => {
  it("decodes a well-formed source config, compiling the minutes title pattern case-insensitive", () => {
    const c = parseLegistarSourceConfig({
      legistarClient: "ocsd",
      legistarBodyIds: [138],
      jurisdiction: "oc-san",
      bodySlug: "board",
      minutesMatterTitlePattern: "^ *APPROVAL OF MINUTES *$",
    });
    expect(c.legistarClient).toBe("ocsd");
    expect(c.legistarBodyIds).toEqual([138]);
    expect(c.jurisdiction).toBe("oc-san");
    expect(c.bodySlug).toBe("board");
    expect(c.minutesMatterTitlePattern).not.toBeNull();
    expect(c.minutesMatterTitlePattern?.source).toBe("^ *APPROVAL OF MINUTES *$");
    expect(c.minutesMatterTitlePattern?.test("approval of minutes")).toBe(true);
    expect(c.minutesMatterTitlePattern?.test("COMMITTEE MEETING MINUTES")).toBe(false);
    expect(c.agendaHost).toBeNull();
  });

  it("decodes San Clemente's declared AgendaCenter agenda host", () => {
    const c = parseLegistarSourceConfig({
      legistarClient: "san-clemente",
      legistarBodyIds: [138],
      jurisdiction: "san-clemente",
      bodySlug: "council",
      minutesMatterTitlePattern: "^ *APPROV(E|AL OF) .*(COUNCIL.*MINUTES|MINUTES.*COUNCIL)",
      agendaHost: "civicplus-agendacenter",
      agendaCenterBaseUrl: "https://www.sanclemente.gov",
      agendaCenterCategoryId: 13,
    });
    expect(c.agendaHost).toEqual({
      platform: "civicplus-agendacenter",
      baseUrl: "https://www.sanclemente.gov",
      categoryId: 13,
    });
  });

  it("decodes minutesMatterTitlePattern as null when omitted (schedule-tier body), and refuses a non-string when present", () => {
    const schedule = parseLegistarSourceConfig({
      legistarClient: "octa",
      legistarBodyIds: [138],
      jurisdiction: "octa",
      bodySlug: "board",
    });
    expect(schedule.minutesMatterTitlePattern).toBeNull();
    expect(() =>
      parseLegistarSourceConfig({
        legistarClient: "ocsd",
        legistarBodyIds: [138],
        jurisdiction: "oc-san",
        bodySlug: "board",
        minutesMatterTitlePattern: 42,
      }),
    ).toThrow("minutesMatterTitlePattern");
  });

  it("throws a SyntaxError when minutesMatterTitlePattern is not a valid regex", () => {
    expect(() =>
      parseLegistarSourceConfig({
        legistarClient: "ocsd",
        legistarBodyIds: [138],
        jurisdiction: "oc-san",
        bodySlug: "board",
        minutesMatterTitlePattern: "(APPROVAL",
      }),
    ).toThrow(SyntaxError);
  });

  it("throws when legistarClient is missing", () => {
    expect(() =>
      parseLegistarSourceConfig({
        legistarBodyIds: [138],
        jurisdiction: "oc-san",
        bodySlug: "board",
      }),
    ).toThrow("legistarClient");
  });

  it("decodes Huntington Beach's council, filed under two bodies", () => {
    const c = parseLegistarSourceConfig({
      legistarClient: "huntingtonbeach",
      legistarBodyIds: [138, 231],
      jurisdiction: "huntington-beach",
      bodySlug: "council",
      minutesMatterTitlePattern: "^ *Approved? and Adopt(ed)? Minutes *$",
    });
    expect(c.legistarBodyIds).toEqual([138, 231]);
  });

  it("throws when legistarBodyIds is missing", () => {
    expect(() =>
      parseLegistarSourceConfig({
        legistarClient: "ocsd",
        jurisdiction: "oc-san",
        bodySlug: "board",
      }),
    ).toThrow("legistarBodyIds");
  });

  it("throws when legistarBodyIds is one number rather than a list, or an empty list", () => {
    const decode = (legistarBodyIds: unknown): void => {
      parseLegistarSourceConfig({
        legistarClient: "ocsd",
        legistarBodyIds,
        jurisdiction: "oc-san",
        bodySlug: "board",
      });
    };
    expect(() => decode(138)).toThrow("legistarBodyIds");
    expect(() => decode([])).toThrow("legistarBodyIds");
  });
});

describe("buildLegistarEventRecordingUrl", () => {
  it("names the InSite player link Fullerton's 2024-02-06 meeting page shows for its EventMedia, on the event's own host", () => {

    expect(
      buildLegistarEventRecordingUrl(
        "https://fullerton.legistar.com/MeetingDetail.aspx?LEGID=2360&GID=546&G=AC149CF2-5213-4D0D-9EBE-C39B20F2FB40",
        "1848",
      ),
    ).toBe("https://fullerton.legistar.com/Video.aspx?Mode=Granicus&ID1=1848&Mode2=Video");
    expect(buildLegistarEventRecordingUrl("https://ocsd.legistar.com/MeetingDetail.aspx?LEGID=1391", "928")).toBe(
      "https://ocsd.legistar.com/Video.aspx?Mode=Granicus&ID1=928&Mode2=Video",
    );
  });

  it("names none for an event with no media, and encodes a media id as a query value", () => {
    expect(buildLegistarEventRecordingUrl("https://fullerton.legistar.com/MeetingDetail.aspx?LEGID=2382", null)).toBeNull();
    expect(buildLegistarEventRecordingUrl("https://x.legistar.com/MeetingDetail.aspx", "a&b")).toBe(
      "https://x.legistar.com/Video.aspx?Mode=Granicus&ID1=a%26b&Mode2=Video",
    );
  });
});

describe("legistarGatewayMatterId", () => {
  it("reads the matter id from the InSite gateway link a generated agenda prints (Fullerton 2021-02-02)", () => {
    expect(legistarGatewayMatterId("http://fullerton.legistar.com/gateway.aspx?m=l&id=/matter.aspx?key=5227")).toBe(5227);
    expect(legistarGatewayMatterId("https://fullerton.legistar.com/gateway.aspx?M=L&ID=matter.aspx?key=5120")).toBe(5120);
  });

  it("reads none from any other link", () => {
    expect(legistarGatewayMatterId("https://fullerton.legistar.com/View.ashx?M=F&ID=9105830")).toBe(null);
    expect(legistarGatewayMatterId("https://fullerton.legistar.com/LegislationDetail.aspx?ID=5227")).toBe(null);
    expect(legistarGatewayMatterId("http://www.zoom.us/join")).toBe(null);
  });
});
