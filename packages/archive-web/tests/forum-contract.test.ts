import { describe, expect, it } from "vitest";
import { requireRecord, requireString } from "@councilalerts/shared";
import { createArchiveReads } from "../src/reads-archive.js";
import type { ArchiveQueryClient, ArchiveQueryPool, ArchiveQueryResult } from "../src/reads-archive.js";
import { handleArchiveRequest } from "../src/routes.js";
import type { ArchiveHttpResponse } from "../src/routes.js";

const DOC_BOUND = "11111111-1111-4111-8111-111111111111";
const DOC_UNBOUND = "22222222-2222-4222-8222-222222222222";

class JsonCaptureResponse implements ArchiveHttpResponse {
  status = 0;
  body = "";
  setHeader(): this {
    return this;
  }
  writeHead(statusCode: number): this {
    this.status = statusCode;
    return this;
  }
  end(chunk?: string): this {
    if (chunk !== undefined) this.body += chunk;
    return this;
  }
}

function makeFixtureRows(): readonly Readonly<Record<string, unknown>>[] {
  return [
    {
      title: "Irvine City Council 2026-05-12 - Item 3.1 - FY 2026-27 Budget Adoption",
      document_id: DOC_BOUND,
      page_number: 2,
      snippet: "Staff recommends adopting the <<budget>> resolution for fiscal year 2026-27.",
      rank: 0.9123,
      total_count: "2",
      category: "irvine.council.staff-report",
      source: "https://irvine.granicus.com/MetaViewer.php?view_id=68&meta_id=1234",
      first_page_timestamp: null,
      deep_link_seconds: null,
      meeting_date: "2026-05-12",
      meeting_links: [
        {
          meetingId: 77,
          date: "2026-05-12",
          meetingType: "regular",
          meetingName: "City Council Regular Meeting",
          jurisdiction: "irvine",
          body: "council",
          role: "attachment",
          agendaItem: {
            id: 501,
            number: "3.1",
            title: "FY 2026-27 Budget Adoption",
          },
          agendaUrl: "https://irvine.granicus.com/GeneratedAgendaViewer.php?clip_id=77",
          videoUrl: "https://irvine.granicus.com/MediaPlayer.php?clip_id=77",
        },
      ],
      home_meeting_id: 77,
      group_match_count: "1",
      total_groups: "2",
      matching_pages: [2, 4],
      matching_page_count: 2,
      matching_documents: "2",
      matching_jurisdictions: "1",
    },
    {
      title: "Irvine Standalone Fiscal Memo",
      document_id: DOC_UNBOUND,
      page_number: 1,
      snippet: "Summary of annual <<budget>> reserve targets.",
      rank: 0.625,
      total_count: "2",
      category: "irvine.council.agenda",
      source: "https://irvine.example.org/standalone.pdf",
      first_page_timestamp: null,
      deep_link_seconds: null,
      meeting_date: "2026-05-12",
      meeting_links: [],
      home_meeting_id: null,
      group_match_count: "1",
      total_groups: "2",
      matching_pages: [1],
      matching_page_count: 1,
      matching_documents: "2",
      matching_jurisdictions: "1",
    },
  ];
}

function requireArray(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} expected array`);
  }
  return value;
}

function assertForumContractPayload(raw: unknown): void {
  const payload = requireRecord(raw, "response");
  const groups = requireArray(payload["groups"], "groups");
  expect(groups).toHaveLength(2);

  const boundGroup = requireRecord(groups[0], "groups[0]");
  const meeting = requireRecord(boundGroup["meeting"], "groups[0].meeting");
  expect(meeting["date"]).toBe("2026-05-12");
  expect(meeting["meetingType"]).toBe("regular");
  expect(meeting["agendaUrl"]).toBe(
    "https://irvine.granicus.com/GeneratedAgendaViewer.php?clip_id=77",
  );
  expect(meeting["videoUrl"]).toBe(
    "https://irvine.granicus.com/MediaPlayer.php?clip_id=77",
  );
  expect(meeting["meetingName"]).toBe("City Council Regular Meeting");
  expect(meeting["meetingTypeLabel"]).toBe("Regular meeting");

  const boundMatches = requireArray(boundGroup["matches"], "groups[0].matches");
  expect(boundMatches).toHaveLength(1);
  const hit = requireRecord(boundMatches[0], "groups[0].matches[0]");
  expect(hit["meetingDate"]).toBe("2026-05-12");
  expect(hit["category"]).toBe("irvine.council.staff-report");
  expect(hit["docTypeLabel"]).toBe("Staff Report");
  expect(requireString(hit["heading"], "heading").length).toBeGreaterThan(0);
  expect(hit["title"]).toBe(
    "Irvine City Council 2026-05-12 - Item 3.1 - FY 2026-27 Budget Adoption",
  );
  expect(hit["meetingAgendaUrl"]).toBe(
    "https://irvine.granicus.com/GeneratedAgendaViewer.php?clip_id=77",
  );
  expect(hit["source"]).toBe(
    "https://irvine.granicus.com/MetaViewer.php?view_id=68&meta_id=1234",
  );
  expect(hit["documentId"]).toBe(DOC_BOUND);
  expect(requireString(hit["snippet"], "snippet")).toContain("<<budget>>");
  expect(hit["agendaItem"] === null || typeof hit["agendaItem"] === "string").toBe(true);

  const items = requireArray(hit["items"], "items");
  expect(items).toHaveLength(1);
  const firstItem = requireRecord(items[0], "items[0]");
  expect(firstItem["number"]).toBe("3.1");
  expect(firstItem["title"]).toBe("FY 2026-27 Budget Adoption");

  const meetings = requireArray(hit["meetings"], "meetings");
  expect(meetings).toHaveLength(1);
  const firstMeeting = requireRecord(meetings[0], "meetings[0]");
  expect(firstMeeting["date"]).toBe("2026-05-12");
  const firstMeetingItem = requireRecord(firstMeeting["agendaItem"], "meetings[0].agendaItem");
  expect(firstMeetingItem["number"]).toBe("3.1");
  expect(firstMeetingItem["title"]).toBe("FY 2026-27 Budget Adoption");

  const unboundGroup = requireRecord(groups[1], "groups[1]");
  expect(unboundGroup["meeting"]).toBeNull();
  const unboundMatches = requireArray(unboundGroup["matches"], "groups[1].matches");
  expect(unboundMatches).toHaveLength(1);
  const unboundHit = requireRecord(unboundMatches[0], "groups[1].matches[0]");
  expect(unboundHit["documentId"]).toBe(DOC_UNBOUND);
  expect(unboundHit["meetingAgendaUrl"]).toBeNull();
  expect(unboundHit["items"]).toEqual([]);
  expect(unboundHit["meetings"]).toEqual([]);
}

describe("CivicForum search wire contract", () => {
  it.each([
    [
      "date-only listing",
      "/public/search?limit=10&jurisdiction=irvine&body=council&date=2026-05-12",
      "",
    ],
    [
      "date + keyword query",
      "/public/search?limit=10&jurisdiction=irvine&body=council&date=2026-05-12&q=budget",
      "'budget'",
    ],
  ])("pins every CivicForum field for %s", async (_label, url, expectedTsquery) => {
    const capturedParams: unknown[][] = [];
    const handler = async (
      text: string,
      values?: readonly unknown[],
    ): Promise<ArchiveQueryResult> => {
      if (text.includes("archive_search(")) {
        capturedParams.push([...(values ?? [])]);
        return { rows: makeFixtureRows() };
      }
      return { rows: [] };
    };
    const client: ArchiveQueryClient = {
      query: handler,
      release: () => undefined,
    };
    const pool: ArchiveQueryPool = {
      connect: async () => client,
      query: handler,
    };
    const reads = createArchiveReads(
      () => pool,
      async () => "[0.1,0.2]",
      () => undefined,
    );
    const res = new JsonCaptureResponse();
    await handleArchiveRequest({ method: "GET", url }, res, reads, {
      siteOrigin: "https://example.com",
    });

    expect(res.status).toBe(200);
    expect(capturedParams).toHaveLength(1);
    expect(capturedParams[0]?.[0]).toBe(expectedTsquery);
    expect(capturedParams[0]?.[1]).toBe(10);
    expect(capturedParams[0]?.[3]).toBe("2026-05-12");
    expect(capturedParams[0]?.[5]).toEqual(["irvine"]);
    expect(capturedParams[0]?.[6]).toBe("%.council.%");

    const parsed: unknown = JSON.parse(res.body);
    assertForumContractPayload(parsed);
  });
});
