import { describe, expect, it } from "vitest";

import {
  buildCivicClerkApiBase,
  buildCivicClerkAttachmentFileUrl,
  buildCivicClerkEventsUrl,
  buildCivicClerkItemReportUrl,
  buildCivicClerkMeetingFileUrl,
  buildCivicClerkMeetingUrl,
  buildCivicClerkPortalBase,
  buildCivicClerkPortalEventUrl,
} from "../../../src/clients/civicclerk/urls.js";

const API = "https://fountainvalleyca.api.civicclerk.com/v1";

describe("CivicClerk URL builders", () => {
  it("roots the API and the portal on the tenant subdomain", () => {
    expect(buildCivicClerkApiBase("fountainvalleyca")).toBe(API);
    expect(buildCivicClerkPortalBase("fountainvalleyca")).toBe(
      "https://fountainvalleyca.portal.civicclerk.com",
    );
  });

  it("filters the event list by category, oldest first, with no $top", () => {
    expect(buildCivicClerkEventsUrl(API, 26)).toBe(
      `${API}/Events?$filter=categoryId%20eq%2026&$orderby=startDateTime%20asc`,
    );
  });

  it("addresses a meeting's item tree by its agenda id", () => {
    expect(buildCivicClerkMeetingUrl(API, 2991)).toBe(`${API}/Meetings/2991`);
  });

  it("names an item report by its tree and its id", () => {
    expect(buildCivicClerkItemReportUrl("https://lagunahillsca.api.civicclerk.com/v1", 826, 1687)).toBe(
      "https://lagunahillsca.api.civicclerk.com/v1/Meetings/826?reportId=1687",
    );
  });

  it("addresses published files and attachments by their stable routes", () => {
    expect(buildCivicClerkMeetingFileUrl(API, 2448)).toBe(
      `${API}/Meetings/GetMeetingFileStream(fileId=2448,plainText=false)`,
    );
    expect(buildCivicClerkAttachmentFileUrl(API, 1271)).toBe(
      `${API}/Meetings/GetAttachmentFile(fileId=1271)`,
    );
  });

  it("links a meeting's public files page", () => {
    expect(
      buildCivicClerkPortalEventUrl("https://fountainvalleyca.portal.civicclerk.com", 3020),
    ).toBe("https://fountainvalleyca.portal.civicclerk.com/event/3020/files");
  });
});
