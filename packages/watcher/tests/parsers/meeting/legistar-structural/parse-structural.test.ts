import {
  describe,
  expect,
  it,
} from "vitest";
import { MeetingType } from "@councilalerts/civic-sources";
import type { LegistarClient } from "../../../../src/clients/legistar/client.js";
import type {
  LegistarEventItem,
  LegistarMatterAttachment,
} from "../../../../src/clients/legistar/types.js";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import {
  createRealHttpClient,
  knownPlatformKeyMember,
  PlatformKeyType,
  ValidationError,
  type HttpClient,
} from "@councilalerts/shared";
import {
  _resetClientFactoryForTesting,
  _setClientFactoryForTesting,
  legistarUserAgent,
  parseLegistarStructural,
} from "../../../../src/parsers/meeting/legistar-structural/orchestrator.js";
import {
  buildParserContext,
} from "../../../_test-hooks.js";
import {
  SOURCE_CONFIG,
  attachment,
  event,
  eventItem,
  makeFakeClient,
  matter,
  installLegistarFixture,
} from "./_harness.js";

installLegistarFixture();

describe("parseLegistarStructural", () => {
  it("walks events + items + matters + attachments and projects ParsedMeeting[] with matched minutes + agendaItems", async () => {
    const events = [
      event(1472, "2025-05-28"),
      event(1473, "2025-04-23"),
    ];
    const matters = [
      matter(6773, "APPROVAL OF MINUTES", "2025-12-18"),
      matter(6774, "EMPLOYEE SERVICE AWARDS", "2025-05-01"),
    ];
    const attachmentsByMatter = new Map<
      number,
      readonly LegistarMatterAttachment[]
    >([
      [
        6773,
        [
          attachment(11, "05-28-2025 Board of Directors Meeting Minutes", "https://x/may.pdf"),
          attachment(12, "Agenda Report", "https://x/ar.pdf"),
        ],
      ],
      [
        6774,
        [attachment(13, "Staff Report", "https://x/awards-sr.pdf")],
      ],
    ]);
    const itemsByEvent = new Map<number, readonly LegistarEventItem[]>([
      [
        1472,
        [
          eventItem(60138, { agendaNumber: "1.", title: "CALL TO ORDER" }),
          eventItem(60200, {
            agendaNumber: "5.",
            title: "EMPLOYEE SERVICE AWARDS",
            matterId: 6774,
            actionName: "Receive and File",
          }),
        ],
      ],
      [
        1473,
        [eventItem(60300, { agendaNumber: "1.", title: "CALL TO ORDER" })],
      ],
    ]);
    const client = makeFakeClient({
      events,
      matters,
      attachmentsByMatterId: attachmentsByMatter,
      itemsByEventId: itemsByEvent,
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());

    expect(out.length).toBe(2);
    expect(out[0]?.date).toBe("2025-05-28");
    expect(out[0]?.minutesUrl).toBe("https://x/may.pdf");
    expect(out[0]?.agendaItems.length).toBe(2);
    expect(out[0]?.agendaItems[1]?.attachments[0]?.url).toBe("https://x/awards-sr.pdf");
    expect(out[0]?.agendaItems[1]?.attachments[0]?.attachmentType).toBe("staff_report");
    expect(out[1]?.date).toBe("2025-04-23");
    expect(out[1]?.minutesUrl).toBe(null);
    expect(out[1]?.agendaItems.length).toBe(1);

    expect(client._calls.itemsByEventId.get(1472)).toBe(1);
    expect(client._calls.itemsByEventId.get(1473)).toBe(1);
    expect(client._calls.attachmentsByMatterId.get(6773)).toBe(1);
    expect(client._calls.attachmentsByMatterId.get(6774)).toBe(1);
    expect(client._calls.events).toBe(1);
    expect(client._calls.matters).toBe(1);
  });

  it("finds minutes through the watcher's own title pattern, joined to its meeting dates (Huntington Beach shapes, 2026-09-25)", async () => {
    const events = [event(2001, "2026-04-07"), event(2002, "2026-04-21")];
    const matters = [
      matter(9586, "Approve and Adopt Minutes", "2026-04-09"),
      matter(9587, "APPROVAL OF MINUTES", "2026-04-09"),
    ];
    const attachmentsByMatter = new Map<number, readonly LegistarMatterAttachment[]>([
      [
        9586,
        [
          attachment(21, "2026-04-07 rm", "https://x/0407.pdf"),
          attachment(22, "4.20.26 SC - 2 Emails", "https://x/emails.pdf"),
        ],
      ],
      [9587, [attachment(23, "04-21-2026 Board Meeting Minutes", "https://x/ocsd-shape.pdf")]],
    ]);
    const client = makeFakeClient({ events, matters, attachmentsByMatterId: attachmentsByMatter });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(
      {
        ...SOURCE_CONFIG,
        legistarClient: "huntingtonbeach",
        jurisdiction: "huntington-beach",
        bodySlug: "council",
        minutesMatterTitlePattern: "^ *Approved? and Adopt(ed)? Minutes *$",
      },
      buildParserContext(),
    );
    expect(out.map((m) => [m.date, m.minutesUrl])).toEqual([
      ["2026-04-07", "https://x/0407.pdf"],
      ["2026-04-21", null],
    ]);

    expect(client._calls.attachmentsByMatterId.get(9586)).toBe(1);
    expect(client._calls.attachmentsByMatterId.has(9587)).toBe(false);
  });

  it("leads an item's files with its matter text as the staff report, and a minutes matter's text joins no meeting (Huntington Beach matter 9963, 2026-09-15)", async () => {
    const textUrl = "https://webapi.legistar.com/v1/huntingtonbeach/matters/9963/texts/11114";
    const events = [event(2101, "2026-09-15")];
    const matters = [matter(9586, "Approve and Adopt Minutes", "2026-09-17")];
    const client = makeFakeClient({
      events,
      matters,
      attachmentsByMatterId: new Map([
        [9963, [attachment(31, "Contract", "https://x/contract.pdf")]],
        [9586, [attachment(21, "2026-09-15 rm", "https://x/0915.pdf")]],
      ]),
      itemsByEventId: new Map([[2101, [eventItem(70020, { agendaNumber: "20.", title: "Newland House Museum", matterId: 9963 })]]]),
      reportsByMatterId: new Map([
        [9963, attachment(11114, "Staff Report", textUrl)],
        [9586, attachment(11001, "Staff Report", "https://webapi.legistar.com/v1/huntingtonbeach/matters/9586/texts/11001")],
      ]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(
      { ...SOURCE_CONFIG, legistarClient: "huntingtonbeach", jurisdiction: "huntington-beach", bodySlug: "council", minutesMatterTitlePattern: "^ *Approved? and Adopt(ed)? Minutes *$" },
      buildParserContext(),
    );
    expect(out[0]?.agendaItems[0]?.attachments.map((a) => [a.url, a.attachmentType])).toEqual([
      [textUrl, "staff_report"],
      ["https://x/contract.pdf", "other"],
    ]);
    expect(out[0]?.minutesUrl).toBe("https://x/0915.pdf");

    expect(client._calls.reportsByMatterId.get(9963)).toBe(1);
    expect(client._calls.reportsByMatterId.has(9586)).toBe(false);
  });

  it("leaves out the matter text of a matter that attaches its report as a file (Costa Mesa matter 3763, 2026-07-21)", async () => {

    const report = "https://costamesa.legistar1.com/costamesa/attachments/cd564d99-4fb0-404f-8c8a-87a708d72dd4.pdf";
    const agreement = "https://costamesa.legistar1.com/costamesa/attachments/85bb05c1-2403-4011-81c1-90f4ed3829c2.pdf";
    const client = makeFakeClient({
      events: [event(2201, "2026-07-21")],
      matters: [],
      attachmentsByMatterId: new Map([
        [3763, [attachment(41, "1. Flock User Agreement", agreement), attachment(43, "Agenda Report", report)]],
      ]),
      itemsByEventId: new Map([
        [2201, [eventItem(80001, { agendaNumber: "1.", title: "FLOCK SAFETY AUTOMATED LICENSE PLATE READER (ALPR) REPORT AND PRESENTATION", matterId: 3763 })]],
      ]),
      reportsByMatterId: new Map([[3763, attachment(4129, "Staff Report", "https://webapi.legistar.com/v1/costamesa/matters/3763/texts/4129")]]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(
      { ...SOURCE_CONFIG, legistarClient: "costamesa", jurisdiction: "costa-mesa", bodySlug: "council" },
      buildParserContext(),
    );
    expect(out[0]?.agendaItems[0]?.attachments.map((a) => [a.url, a.attachmentType])).toEqual([
      [agreement, "other"],
      [report, "staff_report"],
    ]);
  });

  it("skips the matter + attachment + items fetches entirely when there are no events", async () => {
    const client = makeFakeClient({
      events: [],
      matters: [matter(6773, "APPROVAL OF MINUTES", "2025-12-18")],
      attachmentsByMatterId: new Map(),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out).toEqual([]);
    expect(client._calls.events).toBe(1);
    expect(client._calls.matters).toBe(0);
    expect(client._calls.attachmentsByMatterId.size).toBe(0);
    expect(client._calls.itemsByEventId.size).toBe(0);
  });

  it("emits ParsedMeetings with minutesUrl=null + empty agendaItems when there are no items + no APPROVAL OF MINUTES matters", async () => {
    const client = makeFakeClient({
      events: [event(1472, "2025-05-28")],
      matters: [matter(7000, "EMPLOYEE AWARDS", "2025-01-01")],
      attachmentsByMatterId: new Map(),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out.length).toBe(1);
    expect(out[0]?.minutesUrl).toBe(null);
    expect(out[0]?.agendaItems).toEqual([]);
  });

  it("reads the agenda of an event no row, item or page types, and takes the cancellation its notice names", async () => {

    const notice = event(1990, "2022-01-04");
    const client = makeFakeClient({
      events: [
        notice,
        event(1991, "2022-01-18"),
        event(1992, "2022-02-01", { comment: "Meeting cancelled" }),
        event(1993, "2022-02-15", { agendaFile: null }),
      ],
      matters: [],
      attachmentsByMatterId: new Map(),
      itemsByEventId: new Map([[1991, [eventItem(70001, { agendaNumber: "1.", title: "CALL TO ORDER" })]]]),
      printedByAgendaFile: new Map([
        [notice.agendaFile ?? "", { items: [], notice: MeetingType.Cancelled, sitting: null, date: null, unplaced: null }],
      ]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out.map((m) => [m.date, m.meetingType])).toEqual([
      ["2022-01-04", MeetingType.Cancelled],
      ["2022-01-18", MeetingType.Regular],
      ["2022-02-01", MeetingType.Cancelled],
      ["2022-02-15", MeetingType.Regular],
    ]);
    expect(client._calls.agendasRead).toEqual([notice.agendaFile]);
  });

  it("reads the minutes of an event that posts no agenda and lists no row, and nothing for one that posts neither", async () => {

    const minutes = "https://westminsterca.legistar1.com/westminsterca/attachments/4c5e5dbb-47d2-4039-9c25-521696768640.pdf";
    const minutesItem = (number: string, title: string): ParsedAgendaItem =>
      Object.freeze({ number, title, section: null, action: null, description: null, attachments: [] });
    const client = makeFakeClient({
      events: [
        event(1464, "2025-08-20", { agendaFile: null, comment: "Special Meeting" }),
        event(1465, "2025-08-27", { agendaFile: null }),
      ],
      matters: [],
      attachmentsByMatterId: new Map(),
      inSiteMinutesByEventId: new Map([[1464, minutes]]),
      printedByAgendaFile: new Map([
        [
          minutes,
          {
            items: [
              minutesItem("1.", "ORAL COMMUNICATIONS – AGENDA ITEMS ONLY"),
              minutesItem("2.", "City Council Tour of Various Mixed-Use Sites."),
              minutesItem("3.", "COUNCIL ADJOURNMENT"),
            ],
            notice: null,
            sitting: null,
            date: null,
            unplaced: null,
          },
        ],
      ]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out.map((m) => [m.date, m.meetingType, m.minutesUrl, m.agendaItems.map((i) => i.number)])).toEqual([
      ["2025-08-20", MeetingType.Special, minutes, ["1.", "2.", "3."]],
      ["2025-08-27", MeetingType.Regular, null, []],
    ]);
    expect(client._calls.agendasRead).toEqual([minutes]);
  });

  it("leaves out an event that lists no row and prints a blank agenda beside an event of its hour that lists rows", async () => {
    const client = makeFakeClient({
      events: [event(4433, "2026-05-26", { eventTime: "4:00 PM" }), event(4556, "2026-05-26", { eventTime: "4:00 PM" })],
      matters: [],
      attachmentsByMatterId: new Map(),
      itemsByEventId: new Map([[4433, [eventItem(70001, { agendaNumber: "1.", title: "CALL TO ORDER" })]]]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out.map((m) => m.platformKeys[0]?.keyValue)).toEqual(["4433"]);
  });

  it("ingests InSite-only events (null agendaFile, published UTC set) via the resolve hook — the 2026-07-02 incident shape", async () => {

    const events = [
      event(1553, "2026-06-24", {
        agendaFile: null,
        agendaLastPublishedUtc: "2026-06-18T22:53:07.017",
      }),
      event(1554, "2026-12-16", {
        agendaFile: null,
        agendaStatusName: "Scheduled",
        agendaLastPublishedUtc: null,
      }),
    ];
    const client = makeFakeClient({
      events,
      matters: [],
      attachmentsByMatterId: new Map(),
      inSiteAgendaByEventId: new Map([
        [
          1553,
          "https://ocsd.legistar.com/View.ashx?M=A&ID=1325269&GUID=183B2B3F-B92C-4E6F-AC02-B16D325D2053",
        ],
      ]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());

    expect(out.length).toBe(1);
    expect(out[0]?.date).toBe("2026-06-24");
    expect(out[0]?.agendaUrl).toBe(
      "https://ocsd.legistar.com/View.ashx?M=A&ID=1325269&GUID=183B2B3F-B92C-4E6F-AC02-B16D325D2053",
    );
    expect(out[0]?.agendaExtractUrl).toBe(
      "https://ocsd.legistar.com/View.ashx?M=A&ID=1325269&GUID=183B2B3F-B92C-4E6F-AC02-B16D325D2053",
    );

    expect(client._calls.resolveByEventId.get(1553)).toBe(1);
    expect(client._calls.resolveByEventId.has(1554)).toBe(false);
  });

  it("takes the InSite minutes link for an event whose minutes Legistar publishes only on InSite (live Huntington Beach 1754, 2020-04-20)", async () => {

    const inSiteMinutes =
      "https://huntingtonbeach.legistar.com/View.ashx?M=M&ID=761821&GUID=EFA662F4-EB95-4CA8-81DF-4F9D57A11CE2";
    const client = makeFakeClient({
      events: [event(1754, "2020-04-20"), event(1755, "2020-05-04")],
      matters: [matter(9586, "Approve and Adopt Minutes", "2020-05-18")],
      attachmentsByMatterId: new Map([
        [9586, [attachment(21, "2020-05-04 rm", "https://x/0504.pdf")]],
      ]),
      inSiteMinutesByEventId: new Map([[1754, inSiteMinutes]]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(
      {
        ...SOURCE_CONFIG,
        legistarClient: "huntingtonbeach",
        jurisdiction: "huntington-beach",
        bodySlug: "council",
        minutesMatterTitlePattern: "^ *Approved? and Adopt(ed)? Minutes *$",
      },
      buildParserContext(),
    );
    expect(out.map((m) => [m.date, m.agendaUrl, m.minutesUrl])).toEqual([
      ["2020-04-20", "https://ocsd.legistar1.com/ocsd/meetings/x/1754_Agenda.pdf", inSiteMinutes],
      ["2020-05-04", "https://ocsd.legistar1.com/ocsd/meetings/x/1755_Agenda.pdf", "https://x/0504.pdf"],
    ]);

    expect(client._calls.resolveByEventId.get(1754)).toBe(1);
    expect(client._calls.resolveByEventId.get(1755)).toBe(1);
  });

  it("keeps the approval-matter minutes over an InSite link for the same meeting, so an indexed meeting never changes URL", async () => {
    const client = makeFakeClient({
      events: [event(1472, "2025-05-28")],
      matters: [matter(6773, "APPROVAL OF MINUTES", "2025-12-18")],
      attachmentsByMatterId: new Map([
        [6773, [attachment(11, "05-28-2025 Board of Directors Meeting Minutes", "https://x/may.pdf")]],
      ]),
      inSiteMinutesByEventId: new Map([[1472, "https://ocsd.legistar.com/View.ashx?M=M&ID=1&GUID=A"]]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out[0]?.minutesUrl).toBe("https://x/may.pdf");
  });

  it("keeps EventMinutesFile, and the client reports no InSite minutes for it (City of Orange shape)", async () => {
    const client = makeFakeClient({
      events: [event(1472, "2025-05-28", { minutesFile: "https://x/event-minutes.pdf" })],
      matters: [],
      attachmentsByMatterId: new Map(),
      inSiteMinutesByEventId: new Map([[1472, "https://ocsd.legistar.com/View.ashx?M=M&ID=1&GUID=A"]]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out[0]?.minutesUrl).toBe("https://x/event-minutes.pdf");

    expect(client._calls.matters).toBe(0);
  });

  it("bounds getMattersOfBodies to the earliest surviving event lacking minutesFile and skips pre-archiveFloorDate events before per-event fetches", async () => {
    const client = makeFakeClient({
      events: [
        event(3001, "2026-12-01"),
        event(3002, "2026-11-17"),
        event(3003, "2026-11-03", { minutesFile: "https://x/already-has-minutes.pdf" }),
        event(3004, "2019-12-10"),
      ],
      matters: [matter(7001, "APPROVAL OF MINUTES", "2026-12-01")],
      attachmentsByMatterId: new Map([
        [7001, [attachment(71, "11-17-2026 City Council Meeting Minutes", "https://x/1117.pdf")]],
      ]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(
      SOURCE_CONFIG,
      buildParserContext({ archiveFloorDate: "2020-01-01" }),
    );
    expect(out.map((m) => m.date)).toEqual(["2026-12-01", "2026-11-17", "2026-11-03"]);
    expect(out[1]?.minutesUrl).toBe("https://x/1117.pdf");
    expect(client._calls.resolveByEventId.has(3004)).toBe(false);
    expect(client._calls.itemsByEventId.has(3004)).toBe(false);
    expect(client._calls.matterSinceDates).toEqual(["2026-11-17"]);
  });

  it("re-seeds the InSite minutes link from the client, never from the API row", async () => {

    const client = makeFakeClient({
      events: [event(1472, "2025-05-28", { inSiteMinutesFile: "https://x/stray.pdf" })],
      matters: [],
      attachmentsByMatterId: new Map(),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out[0]?.minutesUrl).toBe(null);
  });

  it("does NOT call the resolve hook for known (deduped) events — steady-state polls stay cheap", async () => {
    const client = makeFakeClient({
      events: [
        event(1553, "2026-06-24", {
          agendaFile: null,
          agendaLastPublishedUtc: "2026-06-18T22:53:07.017",
        }),
      ],
      matters: [],
      attachmentsByMatterId: new Map(),
      inSiteAgendaByEventId: new Map([[1553, "https://x/resolved.pdf"]]),
    });
    _setClientFactoryForTesting(() => client);
    const ctx = buildParserContext({
      getKnownPlatformKeys: async () => new Set([knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "1553")]),
    });
    const out = await parseLegistarStructural(SOURCE_CONFIG, ctx);
    expect(out).toEqual([]);
    expect(client._calls.resolveByEventId.size).toBe(0);
  });

  it("keeps the meeting with agendaUrl=inSiteUrl + agendaExtractUrl=null when InSite resolution finds no link", async () => {

    const client = makeFakeClient({
      events: [
        event(1600, "2026-05-27", {
          agendaFile: null,
          agendaLastPublishedUtc: "2026-05-20T00:00:00",
        }),
      ],
      matters: [],
      attachmentsByMatterId: new Map(),
      // 1600 absent from the map → resolves to null.
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(out.length).toBe(1);
    expect(out[0]?.agendaUrl).toBe(
      "https://ocsd.legistar.com/MeetingDetail.aspx?LEGID=1600",
    );
    expect(out[0]?.agendaExtractUrl).toBe(null);
  });

  it("reads every body the source names, typing a commented special meeting and dropping a test (Huntington Beach's body 231, 2026-10-16)", async () => {

    const nonCouncil = { bodyId: 231, bodyName: "NA- City Council" };
    const events = [
      event(2939, "2022-10-10", { ...nonCouncil, comment: "GRANICUS TEST" }),
      event(2052, "2021-04-05", { bodyName: "City Council/Public Financing Authority" }),
      event(2290, "2021-03-29", { ...nonCouncil, comment: "Special Meeting" }),
    ];
    const client = makeFakeClient({ events, matters: [], attachmentsByMatterId: new Map() });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(
      {
        ...SOURCE_CONFIG,
        legistarClient: "huntingtonbeach",
        legistarBodyIds: [138, 231],
        jurisdiction: "huntington-beach",
        bodySlug: "council",
        minutesMatterTitlePattern: "^ *Approved? and Adopt(ed)? Minutes *$",
      },
      buildParserContext(),
    );
    expect(out.map((m) => [m.date, m.meetingType])).toEqual([
      ["2021-04-05", MeetingType.Regular],
      ["2021-03-29", MeetingType.Special],
    ]);
    expect(client._calls.bodiesRead).toEqual(["events 138,231", "matters 138,231"]);
  });

  it("rejects a malformed source config", async () => {
    await expect(
      parseLegistarStructural(
        { legistarClient: "ocsd", jurisdiction: "oc-san", bodySlug: "board" },
        buildParserContext(),
      ),
    ).rejects.toThrow("legistarBodyIds");
  });

  it("skips events whose eventId is on getKnownPlatformKeys (already-parsed historical dedup)", async () => {

    const client = makeFakeClient({
      events: [event(1472, "2025-05-28"), event(1473, "2025-04-23")],
      matters: [],
      attachmentsByMatterId: new Map(),
    });
    _setClientFactoryForTesting(() => client);
    const ctx = buildParserContext({

      getKnownPlatformKeys: async () => new Set([knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "1472")]),
    });
    const out = await parseLegistarStructural(SOURCE_CONFIG, ctx);
    expect(out.length).toBe(1);
    expect(out[0]?.date).toBe("2025-04-23");

    expect(client._calls.itemsByEventId.get(1473)).toBe(1);
    expect(client._calls.itemsByEventId.has(1472)).toBe(false);
  });

  it("returns empty when every event is on getKnownPlatformKeys (steady-state poll)", async () => {
    const client = makeFakeClient({
      events: [event(1472, "2025-05-28"), event(1473, "2025-04-23")],
      matters: [],
      attachmentsByMatterId: new Map(),
    });
    _setClientFactoryForTesting(() => client);
    const ctx = buildParserContext({
      getKnownPlatformKeys: async () =>
        new Set([
          knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "1472"),
          knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "1473"),
        ]),
    });
    const out = await parseLegistarStructural(SOURCE_CONFIG, ctx);
    expect(out).toEqual([]);

    expect(client._calls.matters).toBe(0);
    expect(client._calls.itemsByEventId.size).toBe(0);
  });

  it("_resetClientFactoryForTesting restores the production factory (sentinel)", async () => {
    _setClientFactoryForTesting((): LegistarClient => {
      throw new Error("SENTINEL: test factory should not fire after reset");
    });
    _resetClientFactoryForTesting();

    await expect(
      parseLegistarStructural(
        {
          ...SOURCE_CONFIG,
          legistarClient: "ocsd-test-unroutable.invalid",
          legistarBodyIds: [999],
        },
        buildParserContext(),
      ),
    ).rejects.toThrow(
      "OFF_LOOPBACK_REQUEST: make check refuses https://webapi.legistar.com/v1/ocsd-test-unroutable.invalid/events",
    );
  });

  it("sends an identifying User-Agent derived from SITE_ORIGIN with no URL scheme (Akamai 403 guard)", async () => {
    _resetClientFactoryForTesting();
    const seenUserAgents: string[] = [];
    const realHttp = createRealHttpClient();
    const recordingHttp: HttpClient = {
      ...realHttp,
      get: async (url, options) => {
        const ua = options?.headers?.["user-agent"] ?? "";
        seenUserAgents.push(ua);
        return {
          status: 200,
          headers: {},
          setCookies: [],
          url,
          body: "[]",
          bytes: new Uint8Array(),
        };
      },
    };

    const prevOrigin = process.env["SITE_ORIGIN"];
    try {
      process.env["SITE_ORIGIN"] = "https://search.example.com";
      const out = await parseLegistarStructural(
        SOURCE_CONFIG,
        buildParserContext({ httpClient: recordingHttp }),
      );
      expect(out).toEqual([]);
      expect(seenUserAgents.length).toBeGreaterThan(0);
      for (const ua of seenUserAgents) {
        expect(ua).toBe(legistarUserAgent("https://search.example.com"));
        expect(ua).toBe("councilalerts-watcher/1.0 (search.example.com)");
        expect(ua).not.toMatch(/https?:\/\//i);
      }
      delete process.env["SITE_ORIGIN"];
      expect(legistarUserAgent()).toBe("councilalerts-watcher/1.0");
    } finally {
      if (prevOrigin === undefined) {
        delete process.env["SITE_ORIGIN"];
      } else {
        process.env["SITE_ORIGIN"] = prevOrigin;
      }
    }
  });

  it("fails loudly with ValidationError when an event carries a stated but unparseable EventTime", async () => {
    const client = makeFakeClient({
      events: [event(4999, "2026-06-01", { eventTime: "6 PM" })],
      matters: [],
      attachmentsByMatterId: new Map(),
      itemsByEventId: new Map([[4999, [eventItem(1, { agendaNumber: "1.", title: "CALL TO ORDER" })]]]),
    });
    _setClientFactoryForTesting(() => client);

    await expect(
      parseLegistarStructural(SOURCE_CONFIG, buildParserContext()),
    ).rejects.toThrowError(ValidationError);
    await expect(
      parseLegistarStructural(SOURCE_CONFIG, buildParserContext()),
    ).rejects.toThrowError('Event(4999).EventTime: unrecognized wall-clock time "6 PM"');
  });
});
