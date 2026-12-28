import { describe, expect, it } from "vitest";

import {
  buildPrimeGovArchivedMeetingsUrl,
  buildPrimeGovArchivedYearsUrl,
  buildPrimeGovAttachedDocUrl,
  buildPrimeGovSectionAttachmentUrl,
  buildPrimeGovAttachmentUrl,
  buildPrimeGovBase,
  buildPrimeGovDocumentUrl,
  buildPrimeGovItemUrl,
  buildPrimeGovLegacyAttachmentUrl,
  buildPrimeGovMeetingPageUrl,
  buildPrimeGovReportDocumentUrl,
  buildPrimeGovSearchForm,
  buildPrimeGovSearchUrl,
  buildPrimeGovUpcomingMeetingsUrl,
} from "../../../src/clients/primegov/urls.js";

const BASE = "https://sealbeach.primegov.com";

describe("PrimeGov URL builders", () => {
  it("roots a tenant at its primegov.com subdomain", () => {
    expect(buildPrimeGovBase("sealbeach")).toBe(BASE);
  });

  it("composes the three meeting-list routes", () => {
    expect(buildPrimeGovArchivedYearsUrl(BASE)).toBe(
      `${BASE}/api/v2/PublicPortal/GetArchivedMeetingYears`,
    );
    expect(buildPrimeGovArchivedMeetingsUrl(BASE, 2026, 1)).toBe(
      `${BASE}/api/v2/PublicPortal/ListArchivedMeetingsByCommitteeId?year=2026&committeeId=1`,
    );
    expect(buildPrimeGovUpcomingMeetingsUrl(BASE)).toBe(
      `${BASE}/api/v2/PublicPortal/ListUpcomingMeetings`,
    );
  });

  it("composes the agenda page and PDF of a document template", () => {
    expect(buildPrimeGovMeetingPageUrl(BASE, 8414)).toBe(`${BASE}/Portal/Meeting?meetingTemplateId=8414`);
    expect(buildPrimeGovDocumentUrl(BASE, 8412)).toBe(
      `${BASE}/Public/CompiledDocument?meetingTemplateId=8412&compileOutputType=1`,
    );
  });

  it("composes the three item-file routes the agenda pages link", () => {
    expect(buildPrimeGovAttachmentUrl(BASE, "20d2447d-d3c3-496d-8283-697a10859474")).toBe(
      `${BASE}/api/compilemeetingattachmenthistory/historyattachment/?historyId=20d2447d-d3c3-496d-8283-697a10859474`,
    );
    expect(buildPrimeGovLegacyAttachmentUrl("https://lakeforest.primegov.com", 47759)).toBe(
      "https://lakeforest.primegov.com/meeting/attachment/47759.pdf",
    );
    expect(buildPrimeGovReportDocumentUrl("https://santa-ana.primegov.com", 398)).toBe(
      "https://santa-ana.primegov.com/meeting/document/398.pdf",
    );
  });

  it("composes the route of a document a section heading carries", () => {
    expect(buildPrimeGovSectionAttachmentUrl("https://santa-ana.primegov.com", 338)).toBe(
      "https://santa-ana.primegov.com/meetings/sectionattachment?id=338",
    );
  });

  it("composes the search, an item's record and an item's report document", () => {
    expect(buildPrimeGovSearchUrl(BASE)).toBe(`${BASE}/api/v2/PublicPortal/search`);
    expect(buildPrimeGovItemUrl(BASE, "d8a9bcf7-03d7-4bbd-aef0-7f55b5e3b88f")).toBe(
      `${BASE}/api/systemitem/GetForPortalV1/?id=d8a9bcf7-03d7-4bbd-aef0-7f55b5e3b88f`,
    );
    expect(buildPrimeGovAttachedDocUrl(BASE, 1160)).toBe(`${BASE}/api/portal/DownloadSystemItemAttachedDocToBrowser/1160`);
  });

  it("searches one committee on one date, ending the next day", () => {
    expect(buildPrimeGovSearchForm(1, "2023-01-09")).toBe(
      "CommitteeId=1&MeetingDateFrom=2023-01-09&MeetingDateTo=2023-01-10&IsFromAdvanceSearch=true",
    );
    expect(buildPrimeGovSearchForm(1, "2024-12-31")).toBe(
      "CommitteeId=1&MeetingDateFrom=2024-12-31&MeetingDateTo=2025-01-01&IsFromAdvanceSearch=true",
    );
    expect(buildPrimeGovSearchForm(1, "2024-02-28")).toBe(
      "CommitteeId=1&MeetingDateFrom=2024-02-28&MeetingDateTo=2024-02-29&IsFromAdvanceSearch=true",
    );
  });

  it("refuses a search date that is not a real calendar date", () => {
    expect(() => buildPrimeGovSearchForm(1, "2023-02-30")).toThrow(
      'PrimeGov search date is not a real calendar date: "2023-02-30" rolls over to "2023-03-02"',
    );
    expect(() => buildPrimeGovSearchForm(1, "01/09/2023")).toThrow(
      'PrimeGov search date must be a YYYY-MM-DD ISO date, got "01/09/2023"',
    );
  });
});
