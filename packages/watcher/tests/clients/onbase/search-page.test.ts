import { Buffer } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRealOnBaseClient } from "../../../src/clients/onbase/factory.js";
import { decodeOnBaseSearchPageMeetings } from "../../../src/clients/onbase/search-page.js";
import { createRealHttpClient, startStubServer } from "@councilalerts/shared";
import type { StubServer } from "@councilalerts/shared";

import { UA } from "./_helpers.js";

describe("extractSearchPageJson + decodeOnBaseSearchPageMeetings", () => {
  function makeSearchPageHtml(jsonLiteral: string): string {
    return `<html><body><script>showSearchResults(new SearchResults(${jsonLiteral}))</script></body></html>`;
  }

  const validInline = JSON.stringify({
    MeetingTypes: [{ ID: "101", Name: "X" }],
    Meetings: [
      {
        ID: 5186,
        Name: "ZONING ADMINISTRATOR REGULAR MEETING",
        MeetingTypeName: "ZONING ADMINISTRATOR REGULAR",
        Time: "2026-06-10T13:30:00-07:00",
        IsAgendaAvailable: true,
        IsMinutesAvailable: false,
        AgendaUniqueName: "ZA_5186_Agenda_6_10_2026_1_30_00_PM",
        MinutesUniqueName: "",
        LatestDocumentType: 1,
      },
      {
        ID: 5170,
        Name: "ZONING ADMINISTRATOR REGULAR MEETING",
        MeetingTypeName: "ZONING ADMINISTRATOR REGULAR",
        Time: "2026-05-27T13:30:00-07:00",
        IsAgendaAvailable: true,
        IsMinutesAvailable: true,
        AgendaUniqueName: "ZA_5170_Agenda_5_27_2026_1_30_00_PM",
        MinutesUniqueName: "ZA_5170_Minutes_5_27_2026_1_30_00_PM",
        LatestDocumentType: 2,
      },
    ],
  });

  it("decodes the inline JSON into typed meeting structs", () => {
    const html = makeSearchPageHtml(validInline);
    const meetings = decodeOnBaseSearchPageMeetings(html, "ZA");
    expect(meetings).toHaveLength(2);
    expect(meetings[0]?.id).toBe(5186);
    expect(meetings[0]?.name).toBe("ZONING ADMINISTRATOR REGULAR MEETING");
    expect(meetings[0]?.time).toBe("2026-06-10T13:30:00-07:00");
    expect(meetings[0]?.isAgendaAvailable).toBe(true);
    expect(meetings[0]?.isMinutesAvailable).toBe(false);
    expect(meetings[0]?.agendaUniqueName).toBe("ZA_5186_Agenda_6_10_2026_1_30_00_PM");
    expect(meetings[0]?.latestDocumentType).toBe(1);
    expect(meetings[1]?.latestDocumentType).toBe(2);
  });

  it("brace-matches across nested objects inside the payload", () => {
    const nested = JSON.stringify({
      Meetings: [
        {
          ID: 1,
          Name: "X",
          MeetingTypeName: "Y",
          Time: "2026-01-01T00:00:00-08:00",
          IsAgendaAvailable: false,
          IsMinutesAvailable: false,
          AgendaUniqueName: "",
          MinutesUniqueName: "",
          LatestDocumentType: 1,
          Nested: { a: { b: { c: 1 } } },
        },
      ],
    });
    const meetings = decodeOnBaseSearchPageMeetings(
      makeSearchPageHtml(nested),
      "FC",
    );
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.id).toBe(1);
  });

  it("throws when the marker substring is missing (contract drift)", () => {
    expect(() =>
      decodeOnBaseSearchPageMeetings("<html><body>nothing here</body></html>", "ZA"),
    ).toThrow(/marker not found/);
  });

  it("throws when the marker is present but not followed by an object literal", () => {
    const html = `<script>showSearchResults(new SearchResults([1,2,3]))</script>`;
    expect(() => decodeOnBaseSearchPageMeetings(html, "ZA")).toThrow(
      /expected '\{' after marker/,
    );
  });

  it("throws when the brace counter never returns to zero (truncated payload)", () => {

    const html =
      `<script>show` +
      `SearchResults(new ` +
      `SearchResults({"Meetings":[{"never":"closed"</script>`;
    expect(() => decodeOnBaseSearchPageMeetings(html, "ZA")).toThrow(
      /brace-matcher hit end of body/,
    );
  });

  it("throws when the top-level JSON is not an object", () => {
    const html = `<script>showSearchResults(new SearchResults({}))</script>`;

    expect(() => decodeOnBaseSearchPageMeetings(html, "ZA")).toThrow(
      /\"Meetings\" is not an array/,
    );
  });

  it("throws when a meeting entry is not an object", () => {
    const html = makeSearchPageHtml(
      JSON.stringify({ Meetings: [["bad"]] }),
    );
    expect(() => decodeOnBaseSearchPageMeetings(html, "ZA")).toThrow(
      /Meetings\[0\] is not an object/,
    );
  });

  it("throws when LatestDocumentType is out of range", () => {
    const html = makeSearchPageHtml(
      JSON.stringify({
        Meetings: [
          {
            ID: 1,
            Name: "X",
            MeetingTypeName: "Y",
            Time: "2026-01-01T00:00:00-08:00",
            IsAgendaAvailable: false,
            IsMinutesAvailable: false,
            AgendaUniqueName: "",
            MinutesUniqueName: "",
            LatestDocumentType: 3,
          },
        ],
      }),
    );
    expect(() => decodeOnBaseSearchPageMeetings(html, "ZA")).toThrow(
      /LatestDocumentType must be 1 or 2, got 3/,
    );
  });
});

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

describe("createRealOnBaseClient.getSearchPageMeetings (real HTTP)", () => {
  const inlineBody =
    "<html><body><script>showSearchResults(new SearchResults(" +
    JSON.stringify({
      Meetings: [
        {
          ID: 5186,
          Name: "ZA MEETING",
          MeetingTypeName: "ZONING ADMINISTRATOR REGULAR",
          Time: "2026-06-10T13:30:00-07:00",
          IsAgendaAvailable: true,
          IsMinutesAvailable: false,
          AgendaUniqueName: "ZA_5186_Agenda",
          MinutesUniqueName: "",
          LatestDocumentType: 1,
        },
      ],
    }) +
    "))</script></body></html>";

  it("hits the per-instance Search URL and decodes the inline payload", async () => {
    stub.setResponse({
      status: 200,
      body: Buffer.from(inlineBody, "utf-8"),
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    const meetings = await client.getSearchPageMeetings("ZA");
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.id).toBe(5186);

    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    expect(new URL(stub.url + recorded.path).pathname).toBe(
      "/OnBaseAgendaOnlineZA/Meetings/Search",
    );
    expect(recorded.headers["user-agent"]).toBe(UA);
  });

  it("supports the bare instance (empty instanceCode → /OnBaseAgendaOnline/Meetings/Search)", async () => {
    stub.setResponse({
      status: 200,
      body: Buffer.from(inlineBody, "utf-8"),
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await client.getSearchPageMeetings("");
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    expect(new URL(stub.url + recorded.path).pathname).toBe(
      "/OnBaseAgendaOnline/Meetings/Search",
    );
  });

  it("throws with the instanceCode and status when the response is not 200", async () => {
    stub.setResponse({
      status: 503,
      body: Buffer.from("upstream down", "utf-8"),
      contentType: "text/plain",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await expect(client.getSearchPageMeetings("ZA")).rejects.toThrow(
      /OnBase Search page failed for instanceCode=ZA \(503\): upstream down/,
    );
  });
});
