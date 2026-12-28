import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { createRealHttpClient, startStubServer } from "@councilalerts/shared";
import type { StubServer } from "@councilalerts/shared";
import { createRealLegistarClient } from "../../../src/clients/legistar/client.js";
import type { LegistarClient } from "../../../src/clients/legistar/client.js";
import { makeEvent, rewriteLegistarToStub } from "./_harness.js";

const HB_1754_AGENDA_ANCHOR =
  '<a id="ctl00_ContentPlaceHolder1_hypAgenda" href="View.ashx?M=A&amp;ID=761821&amp;GUID=EFA662F4-EB95-4CA8-81DF-4F9D57A11CE2&amp;G=E44B7601-4B58-4055-97F2-CA6D6CA860B6" target="_blank" style="color:Blue;font-family:Tahoma;font-size:10pt;">Agenda</a>';
const HB_1754_MINUTES_ANCHOR =
  '<a id="ctl00_ContentPlaceHolder1_hypMinutes" href="View.ashx?M=M&amp;ID=761821&amp;GUID=EFA662F4-EB95-4CA8-81DF-4F9D57A11CE2&amp;G=E44B7601-4B58-4055-97F2-CA6D6CA860B6" style="color:Blue;font-family:Tahoma;font-size:10pt;">Minutes</a>';

const HB_3946_NO_MINUTES_ANCHOR =
  '<a id="ctl00_ContentPlaceHolder1_hypMinutes" class="minuteNotAvaliableLink" style="color:Gray;font-family:Tahoma;font-size:10pt;">Not&nbsp;available</a>';

const CM_1205_PRESENTATIONS_ANCHOR =
  '<a id="ctl00_ContentPlaceHolder1_hypExtra2" href="View.ashx?M=E2&amp;ID=1189331&amp;GUID=E7FFFB60-CAB4-4FCE-BEFB-238D29C556A0&amp;G=5247A5EF-DEC8-4683-BF5A-81EAA9A32B09"><font face="Tahoma" color="Blue" size="2">Presentations</font></a>';
const NO_PAGE_LISTING = { meetingFiles: [], itemFileNumbers: [] };
const HB_1754_IN_SITE_URL =
  "https://huntingtonbeach.legistar.com/MeetingDetail.aspx?LEGID=1754&GID=716&G=E44B7601-4B58-4055-97F2-CA6D6CA860B6";
const HB_1754_AGENDA_PDF =
  "https://huntingtonbeach.legistar.com/View.ashx?M=A&ID=761821&GUID=EFA662F4-EB95-4CA8-81DF-4F9D57A11CE2";
const HB_1754_MINUTES_PDF =
  "https://huntingtonbeach.legistar.com/View.ashx?M=M&ID=761821&GUID=EFA662F4-EB95-4CA8-81DF-4F9D57A11CE2";

describe("LegistarClient.resolveEventDocuments", () => {
  let stub: StubServer;

  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });

  function clientFor(city: string): LegistarClient {
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    return createRealLegistarClient(city, "test-ua/1.0", httpClient);
  }

  function servePage(status: number, body: string): void {
    stub.setResponse({ status, body, contentType: "text/html; charset=utf-8" });
  }

  it("still reads the page when the API carries both the agenda and the minutes file, for the meeting's own files", async () => {
    servePage(200, `<html>${HB_1754_AGENDA_ANCHOR}${HB_1754_MINUTES_ANCHOR}${CM_1205_PRESENTATIONS_ANCHOR}</html>`);
    const documents = await clientFor("cityoforange").resolveEventDocuments(
      makeEvent({ agendaFile: "https://x/agenda.pdf", minutesFile: "https://x/minutes.pdf", inSiteUrl: HB_1754_IN_SITE_URL }),
    );
    expect(documents).toEqual({
      agendaFile: "https://x/agenda.pdf",
      inSiteMinutesFile: null,
      page: {
        meetingFiles: [
          {
            label: "Presentations",
            url: "https://huntingtonbeach.legistar.com/View.ashx?M=E2&ID=1189331&GUID=E7FFFB60-CAB4-4FCE-BEFB-238D29C556A0",
          },
        ],
        itemFileNumbers: [],
      },
    });
    expect(stub.recorded.length).toBe(1);
  });

  it("reads InSite for the minutes alone when the API carries the agenda but no minutes file (live HB 1754 shape)", async () => {
    servePage(200, `<html>${HB_1754_AGENDA_ANCHOR}${HB_1754_MINUTES_ANCHOR}</html>`);
    const documents = await clientFor("huntingtonbeach").resolveEventDocuments(
      makeEvent({
        agendaFile: "https://huntingtonbeach.legistar1.com/huntingtonbeach/meetings/2020/4/1754_A_City_Council.pdf",
        agendaStatusName: "Final",
        inSiteUrl: HB_1754_IN_SITE_URL,
      }),
    );
    expect(documents).toEqual({
      agendaFile: "https://huntingtonbeach.legistar1.com/huntingtonbeach/meetings/2020/4/1754_A_City_Council.pdf",
      inSiteMinutesFile: HB_1754_MINUTES_PDF,
      page: NO_PAGE_LISTING,
    });
    expect(stub.recorded.length).toBe(1);
    const rec = stub.recorded[0];
    if (rec === undefined) throw new Error("expected one recorded request");
    expect(rec.path).toBe("/MeetingDetail.aspx?LEGID=1754&GID=716&G=E44B7601-4B58-4055-97F2-CA6D6CA860B6");
    expect(rec.headers["accept"]).toBe("text/html");
    expect(rec.headers["user-agent"]).toBe("test-ua/1.0");
  });

  it("resolves the agenda and the minutes from ONE page read when the API carries neither", async () => {
    servePage(200, `<html>${HB_1754_AGENDA_ANCHOR}${HB_1754_MINUTES_ANCHOR}</html>`);
    const documents = await clientFor("huntingtonbeach").resolveEventDocuments(
      makeEvent({ agendaLastPublishedUtc: "2020-04-16T23:00:00", inSiteUrl: HB_1754_IN_SITE_URL }),
    );
    expect(documents).toEqual({ agendaFile: HB_1754_AGENDA_PDF, inSiteMinutesFile: HB_1754_MINUTES_PDF, page: NO_PAGE_LISTING });
    expect(stub.recorded.length).toBe(1);
  });

  it("reads InSite for the agenda alone when the API carries the minutes file, and reports no InSite minutes", async () => {
    servePage(200, `<html>${HB_1754_AGENDA_ANCHOR}${HB_1754_MINUTES_ANCHOR}</html>`);
    const documents = await clientFor("ocsd").resolveEventDocuments(
      makeEvent({
        agendaStatusName: "Final",
        minutesFile: "https://x/minutes.pdf",
        inSiteUrl: HB_1754_IN_SITE_URL,
      }),
    );
    expect(documents).toEqual({ agendaFile: HB_1754_AGENDA_PDF, inSiteMinutesFile: null, page: NO_PAGE_LISTING });
    expect(stub.recorded.length).toBe(1);
  });

  it("returns no InSite minutes when the page's minutes anchor carries no link (live HB 3946 'Not available')", async () => {
    servePage(200, `<html>${HB_1754_AGENDA_ANCHOR}${HB_3946_NO_MINUTES_ANCHOR}</html>`);
    const documents = await clientFor("huntingtonbeach").resolveEventDocuments(
      makeEvent({ agendaFile: "https://x/agenda.pdf", inSiteUrl: HB_1754_IN_SITE_URL }),
    );
    expect(documents).toEqual({ agendaFile: "https://x/agenda.pdf", inSiteMinutesFile: null, page: NO_PAGE_LISTING });
    expect(stub.recorded.length).toBe(1);
  });

  it("reads InSite for the minutes of an event with no published agenda, and leaves its agenda null", async () => {
    servePage(200, `<html>${HB_1754_AGENDA_ANCHOR}${HB_1754_MINUTES_ANCHOR}</html>`);
    const documents = await clientFor("huntingtonbeach").resolveEventDocuments(
      makeEvent({ inSiteUrl: HB_1754_IN_SITE_URL }),
    );
    expect(documents).toEqual({ agendaFile: null, inSiteMinutesFile: HB_1754_MINUTES_PDF, page: NO_PAGE_LISTING });
  });

  it("resolves the agenda on Final status alone (OCSD archive shape: file + lastPublished both null)", async () => {
    servePage(
      200,
      '<html><a href="View.ashx?M=A&amp;ID=1325269&amp;GUID=183B2B3F-B92C-4E6F-AC02-B16D325D2053">Agenda</a></html>',
    );
    const documents = await clientFor("ocsd").resolveEventDocuments(
      makeEvent({
        agendaStatusName: "Final",
        inSiteUrl: "https://ocsd.legistar.com/MeetingDetail.aspx?LEGID=1553",
      }),
    );
    expect(documents).toEqual({
      agendaFile: "https://ocsd.legistar.com/View.ashx?M=A&ID=1325269&GUID=183B2B3F-B92C-4E6F-AC02-B16D325D2053",
      inSiteMinutesFile: null,
      page: NO_PAGE_LISTING,
    });
    expect(stub.recorded.length).toBe(1);
  });

  it("returns a null agenda when the page carries no M=A link", async () => {
    servePage(200, "<html><body>No agenda link here</body></html>");
    const documents = await clientFor("ocsd").resolveEventDocuments(
      makeEvent({
        agendaLastPublishedUtc: "2026-06-18T22:53:07.017",
        inSiteUrl: "https://ocsd.legistar.com/MeetingDetail.aspx?LEGID=1553",
      }),
    );
    expect(documents).toEqual({ agendaFile: null, inSiteMinutesFile: null, page: NO_PAGE_LISTING });
  });

  it("throws loudly on a non-200 InSite response (no silent agenda or minutes drop)", async () => {
    stub.setResponse({ status: 503, body: "Service Unavailable", contentType: "text/plain" });
    await expect(
      clientFor("ocsd").resolveEventDocuments(
        makeEvent({
          agendaLastPublishedUtc: "2026-06-18T22:53:07.017",
          inSiteUrl: "https://ocsd.legistar.com/MeetingDetail.aspx?LEGID=1553",
        }),
      ),
    ).rejects.toThrow(/legistar GET insite-meeting-detail fetch failed: HTTP 503/);
  });

  it("returns no agenda and no InSite minutes when InSite answers 410 for a removed page (live Newport Beach shape, event 4327)", async () => {
    stub.setResponse({
      status: 410,
      body: "The page you requested was removed.",
      contentType: "text/html",
    });
    const documents = await clientFor("newportbeach").resolveEventDocuments(
      makeEvent({
        agendaStatusName: "Final",
        inSiteUrl: "https://newportbeach.legistar.com/MeetingDetail.aspx?LEGID=4327&GID=568",
      }),
    );
    expect(documents).toEqual({ agendaFile: null, inSiteMinutesFile: null, page: NO_PAGE_LISTING });
    expect(stub.recorded.length).toBe(1);
  });

  it("keeps the API's agenda file when InSite answers 410 to a minutes-only read", async () => {
    stub.setResponse({
      status: 410,
      body: "The page you requested was removed.",
      contentType: "text/html",
    });
    const documents = await clientFor("newportbeach").resolveEventDocuments(
      makeEvent({
        agendaFile: "https://x/agenda.pdf",
        inSiteUrl: "https://newportbeach.legistar.com/MeetingDetail.aspx?LEGID=4327&GID=568",
      }),
    );
    expect(documents).toEqual({ agendaFile: "https://x/agenda.pdf", inSiteMinutesFile: null, page: NO_PAGE_LISTING });
    expect(stub.recorded.length).toBe(1);
  });
});
