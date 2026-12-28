import { describe, expect, it } from "vitest";

import {
  AgendaCenterFileKind,
  buildAgendaCenterFileUrl,
  buildAgendaCenterPageUrl,
  buildAgendaCenterYearListForm,
  buildAgendaCenterYearListUrl,
} from "../../../src/clients/civicplus-agendacenter/urls.js";

const BASE = "https://www.lahabraca.gov";

describe("AgendaCenter builders", () => {
  it("composes the page and the year-list route", () => {
    expect(buildAgendaCenterPageUrl(BASE)).toBe(`${BASE}/AgendaCenter`);
    expect(buildAgendaCenterYearListUrl(BASE)).toBe(`${BASE}/AgendaCenter/UpdateCategoryList`);
  });

  it("composes the year-list form the page's changeYear sends", () => {
    expect(buildAgendaCenterYearListForm(2020, 2)).toBe(
      "year=2020&catID=2&startDate=&endDate=&term=&prevVersionScreen=false",
    );
  });

  it("composes agenda and minutes file URLs from a file key", () => {
    expect(buildAgendaCenterFileUrl(BASE, AgendaCenterFileKind.Agenda, "_09212026-2416")).toBe(
      `${BASE}/AgendaCenter/ViewFile/Agenda/_09212026-2416`,
    );
    expect(buildAgendaCenterFileUrl(BASE, AgendaCenterFileKind.Minutes, "_12212020-1413")).toBe(
      `${BASE}/AgendaCenter/ViewFile/Minutes/_12212020-1413`,
    );
  });
});
