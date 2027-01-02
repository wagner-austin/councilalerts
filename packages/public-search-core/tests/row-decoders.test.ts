import { describe, expect, it } from "vitest";
import {
  decodeArchiveCatalogCounts,
  decodeArchiveCategoryLinks,
  decodeArchiveDocument,
  decodeArchiveDocumentPages,
  decodeArchiveDocumentRedirect,
  decodeArchiveSearchResult,
  decodeArchiveWordsAllDropped,
} from "../src/row-decoders.js";

const DOC_ID = "11111111-1111-4111-8111-111111111111";
const TENANT_ID = "22222222-2222-4222-8222-222222222222";
const PAGE_ID = "33333333-3333-4333-8333-333333333333";
const CANONICAL_ID = "44444444-4444-4444-8444-444444444444";

function makeSearchRow(overrides: Readonly<Record<string, unknown>> = {}): Readonly<Record<string, unknown>> {
  return {
    title: "Irvine City Council Agenda 2026-05-12",
    document_id: DOC_ID,
    page_number: 1,
    snippet: "Item 3.1 <<budget>> adoption",
    rank: 0.75,
    total_count: "4",
    category: "irvine.council.agenda",
    source: "https://example.com/agenda.pdf",
    first_page_timestamp: null,
    deep_link_seconds: null,
    meeting_date: "2026-05-12",
    meeting_links: [
      {
        meetingId: 42,
        date: "2026-05-12",
        meetingType: "regular",
        meetingName: "City Council Regular Meeting",
        jurisdiction: "irvine",
        body: "council",
        role: "attachment",
        agendaItem: { id: 9, number: "3.1", title: "FY 2026-27 Budget" },
        agendaUrl: "https://example.com/meeting/42",
        videoUrl: "https://example.com/video/42",
      },
    ],
    home_meeting_id: 42,
    group_match_count: "2",
    total_groups: "3",
    matching_pages: [1, 3],
    matching_page_count: 5,
    matching_documents: "12",
    matching_jurisdictions: "2",
    ...overrides,
  };
}

describe("decodeArchiveSearchResult", () => {
  it("decodes rows with home meeting and window totals", () => {
    const result = decodeArchiveSearchResult([makeSearchRow()]);
    expect(result.total).toBe(4);
    expect(result.totalGroups).toBe(3);
    expect(result.matchingDocuments).toBe(12);
    expect(result.matchingJurisdictions).toBe(2);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.homeMeetingId).toBe(42);
    expect(result.rows[0]?.matchingPages).toEqual([1, 3]);
    expect(result.rows[0]?.matchingPageCount).toBe(5);
    expect(result.rows[0]?.groupMatchCount).toBe(2);
  });

  it("decodes an empty result set and an unbound document with null home_meeting_id", () => {
    expect(decodeArchiveSearchResult([])).toEqual({
      rows: [],
      total: 0,
      totalGroups: 0,
      matchingDocuments: 0,
      matchingJurisdictions: 0,
    });
    const unbound = decodeArchiveSearchResult([
      makeSearchRow({
        meeting_links: [],
        home_meeting_id: null,
        matching_pages: [],
        matching_page_count: 0,
        group_match_count: 1,
      }),
    ]);
    expect(unbound.rows[0]?.homeMeetingId).toBeNull();
  });

  it("falls back deepLinkSeconds to firstPageTimestamp when snippet lacked a timestamp", () => {
    const hms = decodeArchiveSearchResult([
      makeSearchRow({
        first_page_timestamp: "04:12:38",
        deep_link_seconds: null,
      }),
    ]);
    expect(hms.rows[0]?.firstPageTimestamp).toBe("04:12:38");
    expect(hms.rows[0]?.deepLinkSeconds).toBe(15158);

    const ms = decodeArchiveSearchResult([
      makeSearchRow({
        first_page_timestamp: "12:34",
        deep_link_seconds: null,
      }),
    ]);
    expect(ms.rows[0]?.deepLinkSeconds).toBe(754);

    const explicit = decodeArchiveSearchResult([
      makeSearchRow({
        first_page_timestamp: "04:12:38",
        deep_link_seconds: 15341,
      }),
    ]);
    expect(explicit.rows[0]?.deepLinkSeconds).toBe(15341);

    const explicitZero = decodeArchiveSearchResult([
      makeSearchRow({
        first_page_timestamp: "04:12:38",
        deep_link_seconds: 0,
      }),
    ]);
    expect(explicitZero.rows[0]?.deepLinkSeconds).toBe(0);
  });

  it("refuses inconsistent home meeting, page counts, or zero group count", () => {
    expect(() =>
      decodeArchiveSearchResult([makeSearchRow({ home_meeting_id: null })]),
    ).toThrow(/home_meeting_id is null/);
    expect(() =>
      decodeArchiveSearchResult([makeSearchRow({ home_meeting_id: 999 })]),
    ).toThrow(/is not one of the hit's meeting links/);
    expect(() =>
      decodeArchiveSearchResult([
        makeSearchRow({ matching_pages: [1, 2, 3], matching_page_count: 2 }),
      ]),
    ).toThrow(/lists 3 pages of 2 matching/);
    expect(() =>
      decodeArchiveSearchResult([makeSearchRow({ group_match_count: 0 })]),
    ).toThrow(/must count at least the match it is on/);
  });
});

describe("decodeArchiveCatalogCounts", () => {
  it("partitions category and distinct rollup rows", () => {
    const counts = decodeArchiveCatalogCounts([
      {
        level: "all",
        category: null,
        jurisdiction: null,
        body: null,
        documents: 10,
        oldest_meeting_date: "2020-01-14",
        newest_meeting_date: "2026-11-24",
        last_ingested_at: "2026-11-25T00:00:00Z",
      },
      {
        level: "jurisdiction",
        category: null,
        jurisdiction: "irvine",
        body: null,
        documents: 10,
        oldest_meeting_date: "2020-01-14",
        newest_meeting_date: "2026-11-24",
        last_ingested_at: "2026-11-25T00:00:00Z",
      },
      {
        level: "body",
        category: null,
        jurisdiction: "irvine",
        body: "council",
        documents: 10,
        oldest_meeting_date: "2020-01-14",
        newest_meeting_date: "2026-11-24",
        last_ingested_at: "2026-11-25T00:00:00Z",
      },
      {
        level: "category",
        category: "irvine.council.agenda",
        jurisdiction: null,
        body: null,
        documents: 6,
        oldest_meeting_date: "2020-01-14",
        newest_meeting_date: "2026-11-24",
        last_ingested_at: "2026-11-25T00:00:00Z",
      },
    ]);
    expect(counts.distinct).toEqual([
      { jurisdiction: null, body: null, documents: 10 },
      { jurisdiction: "irvine", body: null, documents: 10 },
      { jurisdiction: "irvine", body: "council", documents: 10 },
    ]);
    expect(counts.categories).toEqual([
      {
        category: "irvine.council.agenda",
        documents: 6,
        oldestMeetingDate: "2020-01-14",
        newestMeetingDate: "2026-11-24",
        lastIngestedAt: "2026-11-25T00:00:00Z",
      },
    ]);
  });

  it("refuses unknown levels or body without jurisdiction", () => {
    expect(() =>
      decodeArchiveCatalogCounts([
        { level: "body", jurisdiction: null, body: "council", documents: 1 },
      ]),
    ).toThrow(/without a jurisdiction/);
    expect(() =>
      decodeArchiveCatalogCounts([{ level: "bogus", documents: 1 }]),
    ).toThrow(/not one the catalog function defines/);
  });
});

describe("decodeArchiveCategoryLinks, pages, document, redirect, stopwords", () => {
  it("decodes category links and document pages", () => {
    expect(
      decodeArchiveCategoryLinks([
        { document_id: DOC_ID, category: "irvine.great-park.agenda" },
      ]),
    ).toEqual([{ documentId: DOC_ID, category: "irvine.great-park.agenda" }]);

    expect(
      decodeArchiveDocumentPages([
        {
          id: PAGE_ID,
          document_id: DOC_ID,
          page_number: 2,
          content: "Page two text",
          total_count: "7",
        },
      ]),
    ).toEqual({
      rows: [
        {
          id: PAGE_ID,
          documentId: DOC_ID,
          pageNumber: 2,
          content: "Page two text",
        },
      ],
      total: 7,
    });
  });

  it("decodes document, redirect (present, null canonical, undefined), and words-all-dropped", () => {
    expect(decodeArchiveDocument(undefined)).toBeUndefined();
    const doc = decodeArchiveDocument({
      id: DOC_ID,
      tenant_id: TENANT_ID,
      title: "Agenda",
      source: "https://example.com/a.pdf",
      page_count: 3,
      format: "pdf",
      category: "irvine.council.agenda",
      metadata: {},
      content_hash: "abc123",
      created_at: new Date("2026-05-12T00:00:00Z"),
      meeting_date: "2026-05-12",
    });
    expect(doc?.id).toBe(DOC_ID);
    expect(doc?.meetingDate).toBe("2026-05-12");

    expect(decodeArchiveDocumentRedirect(undefined)).toBeUndefined();
    expect(
      decodeArchiveDocumentRedirect({
        id: DOC_ID,
        canonical_id: CANONICAL_ID,
        deleted_at: "2026-05-13T00:00:00Z",
        reason: "duplicate",
      }),
    ).toEqual({
      documentId: DOC_ID,
      canonicalId: CANONICAL_ID,
      deletedAt: "2026-05-13T00:00:00Z",
      reason: "duplicate",
    });
    expect(
      decodeArchiveDocumentRedirect({
        id: DOC_ID,
        canonical_id: null,
        deleted_at: "2026-05-13T00:00:00Z",
        reason: "withdrawn",
      })?.canonicalId,
    ).toBeUndefined();

    expect(decodeArchiveWordsAllDropped({ dropped: true })).toBe(true);
    expect(decodeArchiveWordsAllDropped({ dropped: false })).toBe(false);
    expect(() => decodeArchiveWordsAllDropped(undefined)).toThrow();
  });
});
