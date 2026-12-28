import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createRealHttpClient,
  startStubServer,
  type StubServer,
} from "@councilalerts/shared";

import { parseOnBaseStructural } from "../../../../../src/parsers/meeting/onbase-structural/index.js";
import {
  onbaseQueryDate,
  ROW_SEARCH_LOOKAHEAD_DAYS,
  ROW_SEARCH_START_WITHOUT_FLOOR,
} from "../../../../../src/parsers/meeting/onbase-structural/row-search.js";
import { buildParserContext } from "../../../../_test-hooks.js";
import { itemDetailHtml, outlineHtml } from "./_harness.js";

const LIMIT_WARNING = `<div class="alert alert-dismissible alert-warning">
The Search Limit has been reached, please refine your search if desired results are not found.
</div>`;

function meetingRow(id: number, day: string, epoch: number, documents: boolean): string {
  const anchors = documents
    ? `<a href="/OnBaseAgendaOnline/Meetings/ViewMeeting?id=${String(id)}&amp;doctype=1">Agenda</a>
<a href="/OnBaseAgendaOnline/Documents/DownloadFile/City_Council_${String(id)}_Agenda.pdf?documentType=1&amp;meetingId=${String(id)}">PDF</a>
<a href="/OnBaseAgendaOnline/Documents/DownloadFile/City_Council_${String(id)}_Agenda_Packet.pdf?documentType=5&amp;meetingId=${String(id)}&amp;isAttachment=True">Agenda Packet</a>
<a href="/OnBaseAgendaOnline/Documents/DownloadFile/City_Council_${String(id)}_Minutes.pdf?documentType=2&amp;meetingId=${String(id)}">PDF</a>`
    : "";
  return `<tr id="meeting-${String(id)}-row" class="meeting-row" data-meeting-id="${String(id)}">
<td class="d-none d-md-table-cell" data-sortable-type="mtgName">City Council</td>
<td class="d-none d-md-table-cell" data-sortable-type="mtgType">City Council Regular</td>
<td class="d-none d-md-table-cell" data-sortable-type="mtgTime" data-sortable-data="${String(epoch)}">${day} 5:00:00 PM</td>
<td>${anchors}</td>
</tr>`;
}

function searchPage(rows: readonly string[], limit: boolean): string {
  return `<html><body>${limit ? LIMIT_WARNING : ""}<table><tbody>${rows.join("\n")}</tbody></table></body></html>`;
}

const ROW_8641 = meetingRow(8641, "1/13/2026", 1768352400, true);

function searches(stub: StubServer): readonly (readonly string[])[] {
  return stub.recorded
    .map((r) => new URL(stub.url + r.path))
    .filter((url) => url.pathname === "/OnBaseAgendaOnline/Meetings/Search")
    .map((url) => [String(url.searchParams.get("dropsv")), String(url.searchParams.get("dropev"))]);
}

const SOURCE_CONFIG = {
  instanceCode: "",
  jurisdiction: "mission-viejo",
  bodySlug: "council",
  meetingTypeNamePrefixes: ["City Council"],
  searchMeetingTypeIds: [104, 105, 106, 107],
};

describe("onbaseQueryDate", () => {
  it("writes M/D/YYYY without padding, read in UTC", () => {
    expect(onbaseQueryDate(new Date("2025-08-21T23:59:59.000Z"))).toBe("8/21/2025");
    expect(onbaseQueryDate(new Date("2027-12-01T00:00:00.000Z"))).toBe("12/1/2027");
  });

  it("runs from 1900 for a body with no floor to 200 days ahead", () => {
    expect([ROW_SEARCH_START_WITHOUT_FLOOR, ROW_SEARCH_LOOKAHEAD_DAYS]).toEqual(["1900-01-01", 200]);
  });
});

describe("parseOnBaseStructural on the meeting-row release (stub server)", () => {
  let stub: StubServer;

  const nowMs = (): number => Date.parse("2026-09-25T12:00:00.000Z");

  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });

  it("lists the declared meeting types from the archive floor and ingests each meeting like any other", async () => {
    stub.queueResponses([
      { status: 200, body: searchPage([ROW_8641], false), contentType: "text/html" },
      {
        status: 200,
        body: outlineHtml([
          { itemId: 20642, isSection: true, label: "CONSENT CALENDAR" },
          { itemId: 20650, isSection: false, label: "1. APPROVAL OF MINUTES" },
        ]),
        contentType: "text/html",
      },
      {
        status: 200,
        body: itemDetailHtml("APPROVAL OF MINUTES", [
          {
            downloadFileName: "Staff_Report.pdf",
            label: "Staff Report",
            meetingId: 8641,
            itemId: 20650,
            publishId: 1,
            documentType: 1,
          },
        ]),
        contentType: "text/html",
      },
    ]);

    const meetings = await parseOnBaseStructural(
      { ...SOURCE_CONFIG, baseUrl: stub.url },
      buildParserContext({ httpClient: createRealHttpClient(), archiveFloorDate: "2020-01-01", nowMs }),
    );

    const search = stub.recorded[0];
    if (search === undefined) throw new Error("expected the Search request");
    const url = new URL(stub.url + search.path);
    expect(url.pathname).toBe("/OnBaseAgendaOnline/Meetings/Search");
    expect([...url.searchParams.entries()]).toEqual([
      ["dropid", "11"],
      ["mtids", "104,105,106,107"],
      ["dropsv", "1/1/2020"],
      ["dropev", "4/13/2027"],
    ]);

    expect(meetings).toHaveLength(1);
    const meeting = meetings[0];
    if (meeting === undefined) throw new Error("expected meeting 8641");
    expect([meeting.platform, meeting.jurisdiction, meeting.bodySlug, meeting.date]).toEqual([
      "onbase", "mission-viejo", "council", "2026-01-13",
    ]);
    expect(meeting.platformKeys).toEqual([{ keyType: "onbase_mtg_id", keyValue: "8641" }]);
    expect(meeting.agendaUrl).toBe(`${stub.url}/OnBaseAgendaOnline/Meetings/ViewMeeting?id=8641&doctype=1`);
    expect(meeting.minutesUrl).toBe(
      `${stub.url}/OnBaseAgendaOnline/Documents/DownloadFileBytes/City_Council_8641_Minutes?documentType=2&meetingId=8641`,
    );
    expect(meeting.agendaItems.map((i) => [i.title, i.section, i.attachments.map((a) => a.title)])).toEqual([
      ["APPROVAL OF MINUTES", "CONSENT CALENDAR", ["Staff Report"]],
    ]);
  });

  it("halves a span whose page reports the search limit until none does, older half first", async () => {

    const older = meetingRow(8001, "3/10/2020", 1583884800, false);
    const middle = meetingRow(8002, "6/9/2022", 1654819200, false);
    const newer = meetingRow(8003, "1/13/2026", 1768352400, false);
    stub.queueResponses([
      { status: 200, body: searchPage([newer], true), contentType: "text/html" },
      { status: 200, body: searchPage([middle], true), contentType: "text/html" },
      { status: 200, body: searchPage([older], false), contentType: "text/html" },
      { status: 200, body: searchPage([middle], false), contentType: "text/html" },
      { status: 200, body: searchPage([newer], false), contentType: "text/html" },
    ]);

    const meetings = await parseOnBaseStructural(
      { ...SOURCE_CONFIG, baseUrl: stub.url },
      buildParserContext({ httpClient: createRealHttpClient(), archiveFloorDate: "2020-01-01", nowMs }),
    );

    expect(searches(stub)).toEqual([
      ["1/1/2020", "4/13/2027"],
      ["1/1/2020", "8/22/2023"],
      ["1/1/2020", "10/26/2021"],
      ["10/27/2021", "8/22/2023"],
      ["8/23/2023", "4/13/2027"],
    ]);
    expect(meetings.map((m) => m.platformKeys[0]?.keyValue)).toEqual(["8001", "8002", "8003"]);
  });

  it("starts at 1900 for a body that declares no archive floor", async () => {
    stub.queueResponses([{ status: 200, body: searchPage([], false), contentType: "text/html" }]);

    const meetings = await parseOnBaseStructural(
      { ...SOURCE_CONFIG, baseUrl: stub.url },
      buildParserContext({ httpClient: createRealHttpClient(), nowMs }),
    );

    expect([meetings, searches(stub)]).toEqual([[], [["1/1/1900", "4/13/2027"]]]);
  });

  it("refuses a single day whose page still reports the search limit", async () => {

    stub.queueResponses([{ status: 200, body: searchPage([ROW_8641], true), contentType: "text/html" }]);

    await expect(
      parseOnBaseStructural(
        { ...SOURCE_CONFIG, baseUrl: stub.url },
        buildParserContext({
          httpClient: createRealHttpClient(),
          archiveFloorDate: "2020-07-19",
          nowMs: () => Date.parse("2020-01-01T12:00:00.000Z"),
        }),
      ),
    ).rejects.toThrow(
      "ONBASE_ROW_SEARCH_DAY_OVER_LIMIT: OnBase meeting-row Search for instanceCode= reported its search limit for 7/19/2020 alone, a day no narrower query can split",
    );
    expect(searches(stub)).toEqual([["7/19/2020", "7/19/2020"]]);
  });
});
