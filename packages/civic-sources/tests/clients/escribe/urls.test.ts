import { describe, expect, it } from "vitest";

import {
  buildEScribeBase,
  buildEScribeCalendarBody,
  buildEScribeCalendarUrl,
  buildEScribeFileUrl,
} from "../../../src/clients/escribe/urls.js";

const BASE = "https://pub-yorbalinda.escribemeetings.com";

describe("eScribe URL builders", () => {
  it("roots a tenant at its public portal host", () => {
    expect(buildEScribeBase("yorbalinda")).toBe(BASE);
  });

  it("names the calendar page method", () => {
    expect(buildEScribeCalendarUrl(BASE)).toBe(`${BASE}/MeetingsCalendarView.aspx/GetCalendarMeetings`);
  });

  it("asks the calendar for the whole of SQL Server's datetime range", () => {
    expect(buildEScribeCalendarBody()).toBe('{"calendarStartDate":"1753-01-01","calendarEndDate":"9999-12-31"}');
  });

  it("addresses a file by its document id", () => {
    expect(buildEScribeFileUrl(BASE, 29166)).toBe(`${BASE}/FileStream.ashx?DocumentId=29166`);
  });
});
