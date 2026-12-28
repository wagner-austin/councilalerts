import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  type StubServer,
  createRealHttpClient,
  knownPlatformKeyMember,
  PlatformKeyType,
  startStubServer,
} from "@councilalerts/shared";
import {
  parseOnBaseStructural,
} from "../../../../../src/parsers/meeting/onbase-structural/index.js";
import {
  buildParserContext,
} from "../../../../_test-hooks.js";
import {
  IAC_SEARCH_PAGE,
  itemDetailHtml,
  outlineHtml,
  searchPageHtml,
} from "./_harness.js";

describe("parseOnBaseStructural (stub server)", () => {
  let stub: StubServer;

  const nowMs = (): number => Date.UTC(1970, 5, 15);

  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });

  it("fetches the search page + per-meeting outline + per-item detail over plain HTTP and emits ParsedMeeting[] with per-item attachments", async () => {

    const SECTION_ITEM_ID = 42470;
    const LEAF_ITEM_ID_4066 = 141017;
    const LEAF_ITEM_ID_5109 = 141029;
    const outlineFor = outlineHtml([
      { itemId: SECTION_ITEM_ID, isSection: true, label: "PUBLIC HEARINGS" },
      { itemId: LEAF_ITEM_ID_4066, isSection: false, label: "1. MINUTES 5-27-26" },
    ]);
    const outlineFor5109 = outlineHtml([
      { itemId: SECTION_ITEM_ID, isSection: true, label: "PRESENTATIONS" },
      { itemId: LEAF_ITEM_ID_5109, isSection: false, label: "1. ITEM ONE" },
    ]);
    const sectionDetail = itemDetailHtml("PUBLIC HEARINGS", []);
    const sectionDetail5109 = itemDetailHtml("PRESENTATIONS", []);
    const leafDetail4066 = itemDetailHtml("MINUTES 5-27-26", [
      {
        downloadFileName: "5-27-26-ZA-MINUTES.pdf",
        label: "5-27-26 ZA - MINUTES",
        meetingId: 4066,
        itemId: LEAF_ITEM_ID_4066,
        publishId: 51254,
        documentType: 1,
      },
    ]);
    const leafDetail5109 = itemDetailHtml("ITEM ONE", [
      {
        downloadFileName: "ITEM-ONE-STAFF-REPORT.pdf",
        label: "Item One Staff Report",
        meetingId: 5109,
        itemId: LEAF_ITEM_ID_5109,
        publishId: 60000,
        documentType: 1,
      },
    ]);

    void sectionDetail;
    void sectionDetail5109;
    stub.setResponsesByPath(new Map([
      ["/OnBaseAgendaOnlineIAC/Meetings/Search", { status: 200, body: IAC_SEARCH_PAGE, contentType: "text/html" }],
      ["/OnBaseAgendaOnlineIAC/Documents/ViewAgenda?meetingId=5109&type=agenda&doctype=1", { status: 200, body: outlineFor5109, contentType: "text/html" }],
      [`/OnBaseAgendaOnlineIAC/Meetings/ViewMeetingAgendaItem?meetingId=5109&itemId=${String(LEAF_ITEM_ID_5109)}&isSection=false&type=agenda`, { status: 200, body: leafDetail5109, contentType: "text/html" }],
      ["/OnBaseAgendaOnlineIAC/Documents/ViewAgenda?meetingId=4066&type=agenda&doctype=1", { status: 200, body: outlineFor, contentType: "text/html" }],
      [`/OnBaseAgendaOnlineIAC/Meetings/ViewMeetingAgendaItem?meetingId=4066&itemId=${String(LEAF_ITEM_ID_4066)}&isSection=false&type=agenda`, { status: 200, body: leafDetail4066, contentType: "text/html" }],
    ]));
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({ httpClient, nowMs });

    const meetings = await parseOnBaseStructural(
      {
        instanceCode: "IAC",
        baseUrl: stub.url,
        jurisdiction: "irvine",
        bodySlug: "investment-advisory-committee",
        meetingTypeNamePrefixes: ["IAC"],
      },
      ctx,
    );

    expect(meetings).toHaveLength(2);
    const m4066 = meetings.find((m) => m.platformKeys[0]?.keyValue === "4066");
    const m5109 = meetings.find((m) => m.platformKeys[0]?.keyValue === "5109");
    if (m4066 === undefined) throw new Error("expected meeting 4066");
    if (m5109 === undefined) throw new Error("expected meeting 5109");

    expect(m4066.platform).toBe("onbase");
    expect(m4066.jurisdiction).toBe("irvine");
    expect(m4066.bodySlug).toBe("investment-advisory-committee");
    expect(m4066.date).toBe("2024-08-14");
    expect(m4066.agendaExtractUrl).toContain("meetingId=4066");
    expect(m4066.minutesUrl).toContain("documentType=2");
    expect(m4066.platformKeys).toEqual([
      { keyType: "onbase_mtg_id", keyValue: "4066" },
    ]);
    expect(m4066.videoUrl).toBe(null);

    expect(m4066.agendaItems).toHaveLength(1);
    expect(m4066.agendaItems[0]?.number).toBe("1");
    expect(m4066.agendaItems[0]?.title).toBe("MINUTES 5-27-26");
    expect(m4066.agendaItems[0]?.section).toBe("PUBLIC HEARINGS");
    expect(m4066.agendaItems[0]?.attachments).toHaveLength(1);
    expect(m4066.agendaItems[0]?.attachments[0]?.title).toBe(
      "5-27-26 ZA - MINUTES",
    );
    expect(m4066.agendaItems[0]?.attachments[0]?.url).toContain(
      "isAttachment=True",
    );

    expect(m5109.date).toBe("2026-05-06");
    expect(m5109.agendaExtractUrl).toContain("meetingId=5109");
    expect(m5109.minutesUrl).toBe(null);
    expect(m5109.agendaUrl).toContain("ViewMeeting?id=5109");
    expect(m5109.agendaItems[0]?.attachments).toHaveLength(1);
    expect(m5109.agendaItems[0]?.attachments[0]?.title).toBe(
      "Item One Staff Report",
    );
  });

  it("emits a dangling outline item from its anchor text instead of failing the whole meeting", async () => {

    const DANGLING_ITEM_ID = 140607;
    const LIVE_ITEM_ID = 140606;
    stub.queueResponses([
      {
        status: 200,
        body: searchPageHtml({
          Meetings: [
            {
              ID: 5111,
              Name: "SUSTAINABILITY COMMISSION REGULAR MEETING",
              MeetingTypeName: "SUSTAINABILITY COMMISSION REGULAR",
              Time: "2026-05-13T16:00:00-07:00",
              IsAgendaAvailable: true,
              IsMinutesAvailable: false,
              AgendaUniqueName: "SUST_5111_Agenda_5_13_2026_4_00_00_PM",
              MinutesUniqueName: "",
              LatestDocumentType: 1,
            },
          ],
        }),
        contentType: "text/html",
      },
      {
        status: 200,
        body: outlineHtml([
          { itemId: 42470, isSection: true, label: "COMMISSION BUSINESS" },
          { itemId: LIVE_ITEM_ID, isSection: false, label: "1. MINUTES" },
          {
            itemId: DANGLING_ITEM_ID,
            isSection: false,
            label: "2. CLIMATE CRISIS ACTION REPORT",
          },
        ]),
        contentType: "text/html",
      },
      { status: 200, body: itemDetailHtml("MINUTES", []), contentType: "text/html" },
      {
        status: 200,

        body: '\r\nItem not found<div class="backToMeetingContent">\r\n\t<a href="#">Back to Meeting Outline</a>\r\n</div>',
        contentType: "text/html",
      },
      {
        status: 200,

        body: "<!DOCTYPE html><html><head><title>Runtime Error</title></head></html>",
        contentType: "application/pdf",
      },
    ]);
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({ httpClient, nowMs });

    const meetings = await parseOnBaseStructural(
      {
        instanceCode: "Sust",
        baseUrl: stub.url,
        jurisdiction: "irvine",
        bodySlug: "sustainability-commission",
        meetingTypeNamePrefixes: ["SUSTAINABILITY"],
      },
      ctx,
    );

    expect(meetings).toHaveLength(1);
    const meeting = meetings[0];
    if (meeting === undefined) throw new Error("expected meeting 5111");

    expect(meeting.agendaItems).toHaveLength(2);
    expect(meeting.agendaItems[0]?.title).toBe("MINUTES");
    expect(meeting.agendaItems[1]?.number).toBe("2");
    expect(meeting.agendaItems[1]?.title).toBe(
      "2. CLIMATE CRISIS ACTION REPORT",
    );
    expect(meeting.agendaItems[1]?.section).toBe("COMMISSION BUSINESS");
    expect(meeting.agendaItems[1]?.attachments).toHaveLength(0);

    expect(meeting.unplacedDocuments).toBeNull();
  });

  it("rejects malformed source config", async () => {
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({ httpClient, nowMs });

    await expect(
      parseOnBaseStructural({ instanceCode: "iac" }, ctx),
    ).rejects.toThrow(/sourceConfig\.baseUrl/);
  });

  it("returns an empty array when the search page's inline payload carries no meetings", async () => {
    stub.setResponse({
      status: 200,
      body: searchPageHtml({ Meetings: [] }),
      contentType: "text/html",
    });
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({ httpClient, nowMs });

    const meetings = await parseOnBaseStructural(
      {
        instanceCode: "IAC",
        baseUrl: stub.url,
        jurisdiction: "irvine",
        bodySlug: "investment-advisory-committee",
        meetingTypeNamePrefixes: ["IAC"],
      },
      ctx,
    );
    expect(meetings).toHaveLength(0);
  });

  it("emits agendaItems: [] when the SPA-sourced meeting has no published agenda (agendaViewUrl=null)", async () => {

    const searchPageNoAgenda = searchPageHtml({
      Meetings: [
        {
          ID: 9100,
          Name: "FUTURE MEETING",
          MeetingTypeName: "IAC REGULAR",
          Time: "2099-01-01T16:00:00-07:00",
          IsAgendaAvailable: false,
          IsMinutesAvailable: false,
          AgendaUniqueName: "",
          MinutesUniqueName: "",
          LatestDocumentType: 1,
        },
      ],
    });
    stub.setResponse({
      status: 200,
      body: searchPageNoAgenda,
      contentType: "text/html",
    });
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({ httpClient, nowMs });

    const meetings = await parseOnBaseStructural(
      {
        instanceCode: "IAC",
        baseUrl: stub.url,
        jurisdiction: "irvine",
        bodySlug: "investment-advisory-committee",
        meetingTypeNamePrefixes: ["IAC"],
      },
      ctx,
    );
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.agendaItems).toHaveLength(0);
  });

  it("skips raws whose onbase_mtg_id is on getKnownPlatformKeys (cross-poll dedup — saves outline + per-item fetches)", async () => {

    stub.setResponse({
      status: 200,
      body: IAC_SEARCH_PAGE,
      contentType: "text/html",
    });
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({
      httpClient,
      nowMs,
      getKnownPlatformKeys: () =>
        Promise.resolve(
          new Set([
            knownPlatformKeyMember(PlatformKeyType.OnbaseMtgId, "4066"),
            knownPlatformKeyMember(PlatformKeyType.OnbaseMtgId, "5109"),
          ]),
        ),
    });

    const meetings = await parseOnBaseStructural(
      {
        instanceCode: "IAC",
        baseUrl: stub.url,
        jurisdiction: "irvine",
        bodySlug: "investment-advisory-committee",
        meetingTypeNamePrefixes: ["IAC"],
      },
      ctx,
    );
    expect(meetings).toHaveLength(0);
  });

  it("merges OBPA historical meetings when obpaAgency is set (no per-item fetches for OBPA raws — agendaViewUrl=null)", async () => {
    const obpaAgendas = {
      Data: [

        { ID: "enc-old", Name: "ZONING ADMINISTRATOR - MEETING: 7/25/2001 - ITEM #AGENDA", Summary: "", Score: 100 },
      ],
    };
    const obpaMinutes = { Data: [] };

    const SECTION_ITEM_ID = 42470;
    const LEAF_ITEM_ID = 141050;
    const outline = outlineHtml([
      { itemId: SECTION_ITEM_ID, isSection: true, label: "PUBLIC HEARINGS" },
      { itemId: LEAF_ITEM_ID, isSection: false, label: "1. ITEM A" },
    ]);
    const leafDetail = itemDetailHtml("ITEM A", []);

    stub.setResponsesByPathQueue(new Map([
      ["/OnBaseAgendaOnlineIAC/Meetings/Search", [{ status: 200, body: IAC_SEARCH_PAGE, contentType: "text/html" }]],
      ["/OnBase/api/DocumentType/FullTextSearch", [
        { status: 200, body: JSON.stringify(obpaAgendas), contentType: "application/json" },
        { status: 200, body: JSON.stringify(obpaMinutes), contentType: "application/json" },
      ]],
      ["/OnBaseAgendaOnlineIAC/Documents/ViewAgenda?meetingId=5109&type=agenda&doctype=1", [{ status: 200, body: outline, contentType: "text/html" }]],
      [`/OnBaseAgendaOnlineIAC/Meetings/ViewMeetingAgendaItem?meetingId=5109&itemId=${String(LEAF_ITEM_ID)}&isSection=false&type=agenda`, [{ status: 200, body: leafDetail, contentType: "text/html" }]],
      ["/OnBaseAgendaOnlineIAC/Documents/ViewAgenda?meetingId=4066&type=agenda&doctype=1", [{ status: 200, body: outline, contentType: "text/html" }]],
      [`/OnBaseAgendaOnlineIAC/Meetings/ViewMeetingAgendaItem?meetingId=4066&itemId=${String(LEAF_ITEM_ID)}&isSection=false&type=agenda`, [{ status: 200, body: leafDetail, contentType: "text/html" }]],
    ]));
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({ httpClient, nowMs });

    const meetings = await parseOnBaseStructural(
      {
        instanceCode: "IAC",
        baseUrl: stub.url,
        jurisdiction: "irvine",
        bodySlug: "investment-advisory-committee",
        meetingTypeNamePrefixes: ["IAC"],
        obpaAgency: "ZONING ADMINISTRATOR",
      },
      ctx,
    );

    expect(meetings.length).toBeGreaterThan(2);
    const dates = meetings.map((m) => m.date);
    expect(dates).toContain("2001-07-25");
    expect(dates).toContain("2024-08-14");
    expect(dates).toContain("2026-05-06");
  });

  it("propagates the OnBaseClient HTTP error when the search page returns 500", async () => {
    stub.setResponse({
      status: 500,
      body: "upstream IIS error",
      contentType: "text/html",
    });
    const httpClient = createRealHttpClient();
    const ctx = buildParserContext({ httpClient, nowMs });

    await expect(
      parseOnBaseStructural(
        {
          instanceCode: "IAC",
          baseUrl: stub.url,
          jurisdiction: "irvine",
          bodySlug: "investment-advisory-committee",
          meetingTypeNamePrefixes: ["IAC"],
        },
        ctx,
      ),
    ).rejects.toThrow(/OnBase Search page failed for instanceCode=IAC \(500\)/);
  });
});
