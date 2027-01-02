import {
  describe,
  expect,
  it,
} from "vitest";
import {
  encodePublicDocumentPagesResponse,
} from "../../src/public-search-types/documents.js";
import {
  encodePublicDocumentPage,
} from "../../src/public-search-types/documents.js";
import {
  encodePublicDocument,
} from "../../src/public-search-types/documents.js";
import {
  TRANSCRIPT_NOTICE,
} from "../../src/transcript-notice.js";
import {
  encodePublicSearchResponse,
} from "../../src/public-search-types/hits.js";
import {
  agendaUrlOnMeetingDate,
  encodePublicSearchHit,
} from "../../src/public-search-types/hits.js";
import type {
  PublicSearchAnswer,
} from "../../src/public-search-types/hits.js";
import {
  MeetingLinkRole,
  PublicSearchSort,
} from "../../src/archive-types.js";
import type { MeetingLink } from "../../src/archive-types.js";
import {
  FULLERTON_MINUTES_LINKS,
  makeDocument,
  makeDocumentPage,
  makeSearchHit,
} from "./_harness.js";

describe("encodePublicSearchHit", () => {
  it("encodes a SearchHit with rank rounded to 4 decimals + resolved labels", () => {
    const hit = makeSearchHit({ rank: 0.03456789 });
    const encoded = encodePublicSearchHit(hit, []);
    expect(encoded).toStrictEqual({
      title: "City Budget FY 2025-2027",
      heading: "City Budget FY 2025-2027",
      agendaItem: null,
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      pageNumber: 3,
      snippet: "The <<General Fund>> balance is $42M",
      rank: 0.0346,
      category: "irvine.finance.adopted-budget",
      source: "https://example.com/budget.pdf",
      firstPageTimestamp: "",
      deepLinkSeconds: null,
      meetingDate: null,
      meetingAgendaUrl: null,
      meetings: [],
      jurisdictionLabel: "Irvine",
      bodyLabel: "Finance",
      docTypeLabel: "Adopted Budget",
      alsoFiledUnder: [],

      items: [],
      matchingPages: [3],
      matchingPageCount: 1,
    });
  });

  it("leads an attachment with its label and item, and reflows its snippet's wrapped lines", () => {

    const hit = makeSearchHit({
      title: "Irvine Council — June 9th, 2026 — Item 6.4: Award a contract",
      category: "irvine.council.attachment",
      meetingDate: "2026-06-09",
      snippet: "the cer-\r\ntification of the\r\n<<Housing>> Element",
    });
    const encoded = encodePublicSearchHit(hit, []);
    expect(encoded.title).toBe("Irvine Council — June 9th, 2026 — Item 6.4: Award a contract");
    expect(encoded.heading).toBe("Award a contract");
    expect(encoded.agendaItem).toBe("6.4");
    expect(encoded.snippet).toBe("the certification of the <<Housing>> Element");
  });

  it("lists the OTHER servable categories a document is filed under, labelled", () => {

    const hit = makeSearchHit({ category: "irvine.council.attachment" });
    const encoded = encodePublicSearchHit(hit, [
      "irvine.council.attachment",
      "costa-mesa.council.attachment",
    ]);
    expect(encoded.alsoFiledUnder).toStrictEqual([
      {
        category: "costa-mesa.council.attachment",
        jurisdictionLabel: "Costa Mesa",
        bodyLabel: "Council",
        docTypeLabel: "Attachment",
      },
    ]);
  });

  it("never announces a link to a category the portal withholds", () => {

    const hit = makeSearchHit({ category: "irvine.council.attachment" });
    const encoded = encodePublicSearchHit(hit, [
      "irvine.council.memo",
      "research.metabolomics.pdf",
    ]);
    expect(encoded.alsoFiledUnder).toStrictEqual([]);
  });

  it("surfaces meetingDate, every meeting link, the agenda of the hit's own date, and labels", () => {

    const hit = makeSearchHit({
      category: "fullerton.council.attachment",
      meetingDate: "2025-01-07",
      meetingLinks: FULLERTON_MINUTES_LINKS,
    });
    const encoded = encodePublicSearchHit(hit, []);
    expect(encoded.meetingDate).toBe("2025-01-07");
    expect(encoded.meetingAgendaUrl).toBe(
      "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1989",
    );
    expect(encoded.meetings).toStrictEqual(FULLERTON_MINUTES_LINKS);
    expect(encoded.jurisdictionLabel).toBe("Fullerton");
    expect(encoded.bodyLabel).toBe("Council");
    expect(encoded.docTypeLabel).toBe("Attachment");
  });

  it("shows no agenda when no link on the hit's date carries one", () => {
    const encoded = encodePublicSearchHit(makeSearchHit({
      meetingDate: "2025-01-21",
      meetingLinks: [
        FULLERTON_MINUTES_LINKS[0],
        { ...FULLERTON_MINUTES_LINKS[1], agendaUrl: null },
      ],
    }), []);
    expect(encoded.meetingAgendaUrl).toBeNull();
    expect(encodePublicSearchHit(makeSearchHit({ meetingLinks: FULLERTON_MINUTES_LINKS }), []).meetingAgendaUrl)
      .toBeNull();
  });
});

describe("agendaUrlOnMeetingDate", () => {
  it("takes the first link on the date that carries an agenda, past one that carries none", () => {
    const sameDayVideoOnly: MeetingLink = {
      ...FULLERTON_MINUTES_LINKS[1],
      meetingId: 48740,
      role: MeetingLinkRole.Transcript,
      agendaItem: null,
      agendaUrl: null,
    };
    expect(agendaUrlOnMeetingDate("2025-01-21", [FULLERTON_MINUTES_LINKS[0], sameDayVideoOnly, FULLERTON_MINUTES_LINKS[1]]))
      .toBe("https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1990");
    expect(agendaUrlOnMeetingDate("2025-01-07", FULLERTON_MINUTES_LINKS))
      .toBe("https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1989");
  });

  it("answers null for an undated hit, a date no link has, and no links", () => {
    expect(agendaUrlOnMeetingDate(null, FULLERTON_MINUTES_LINKS)).toBeNull();
    expect(agendaUrlOnMeetingDate("2025-02-04", FULLERTON_MINUTES_LINKS)).toBeNull();
    expect(agendaUrlOnMeetingDate("2025-01-07", [])).toBeNull();
  });
});

describe("encodePublicSearchHit timing", () => {
  it("threads firstPageTimestamp + deepLinkSeconds through to the encoded shape", () => {

    const hit = makeSearchHit({
      category: "gardengrove.council.transcript",
      source: "https://www.youtube.com/watch?v=kMF1lxrFsmk",
      firstPageTimestamp: "00:38:41",
      deepLinkSeconds: 2428,
    });
    const encoded = encodePublicSearchHit(hit, []);
    expect(encoded.firstPageTimestamp).toBe("00:38:41");
    expect(encoded.deepLinkSeconds).toBe(2428);
    expect(encoded.source).toBe(
      "https://www.youtube.com/watch?v=kMF1lxrFsmk",
    );
  });
});

const EMPTY_ANSWER: PublicSearchAnswer = {
  coverageNotice: null,
  totalGroups: 0,
  totalMatches: 0,
  matchingDocuments: 0,
  matchingJurisdictions: 0,
  sort: PublicSearchSort.Relevance,
  wordsTooCommon: false,
};

describe("encodePublicSearchResponse", () => {
  it("encodes results with pagination metadata", () => {
    const hits = [makeSearchHit()];
    const response = encodePublicSearchResponse(
      hits,
      {
        totalGroups: 30,
        totalMatches: 42,
        matchingDocuments: 25578,
        matchingJurisdictions: 7,
        sort: PublicSearchSort.Date,
        wordsTooCommon: false,
        coverageNotice: null,
      },
      10,
      20,
      [],
      [],
    );
    expect(response.groups.map((group) => group.matches.length)).toStrictEqual([1]);
    expect([response.totalGroups, response.totalMatches]).toStrictEqual([30, 42]);
    expect(response.matchingDocuments).toBe(25578);
    expect(response.matchingJurisdictions).toBe(7);
    expect(response.sort).toBe("date");
    expect(response.wordsTooCommon).toBe(false);
    expect(response.offset).toBe(10);
    expect(response.limit).toBe(20);
    expect(response.relaxedFacets).toStrictEqual([]);
  });

  it("encodes empty results", () => {
    const response = encodePublicSearchResponse([], EMPTY_ANSWER, 0, 20, [], []);
    expect(response.groups).toStrictEqual([]);
    expect([response.totalGroups, response.totalMatches]).toStrictEqual([0, 0]);
    expect(response.matchingDocuments).toBe(0);
    expect(response.matchingJurisdictions).toBe(0);
    expect(response.sort).toBe("relevance");
    expect(response.relaxedFacets).toStrictEqual([]);
  });

  it("carries a stopword-only verdict through to the response", () => {
    const response = encodePublicSearchResponse([], { ...EMPTY_ANSWER, wordsTooCommon: true }, 0, 20, [], []);
    expect(response.wordsTooCommon).toBe(true);
  });

  it("carries the relaxed facets through to the response", () => {

    const response = encodePublicSearchResponse([], EMPTY_ANSWER, 0, 20, [
      "staff report",
    ], []);
    expect(response.relaxedFacets).toStrictEqual(["staff report"]);
  });

  it("attaches each document's own links and nothing else's", () => {
    const joint = makeSearchHit({
      documentId: "11111111-1111-1111-1111-111111111111",
      category: "irvine.council.attachment",
    });
    const plain = makeSearchHit({
      documentId: "22222222-2222-2222-2222-222222222222",
      category: "irvine.council.minutes",
    });
    const response = encodePublicSearchResponse([joint, plain], { ...EMPTY_ANSWER, totalGroups: 2, totalMatches: 2, matchingDocuments: 2 }, 0, 20, [], [
      { documentId: joint.documentId, category: "costa-mesa.council.attachment" },
      { documentId: joint.documentId, category: "costa-mesa.council.agenda" },
      { documentId: "33333333-3333-3333-3333-333333333333", category: "irvine.council.agenda" },
    ]);
    const shown = response.groups.flatMap((group) => group.matches);
    expect(shown[0]?.alsoFiledUnder.map((f) => f.category)).toStrictEqual([
      "costa-mesa.council.attachment",
      "costa-mesa.council.agenda",
    ]);
    expect(shown[1]?.alsoFiledUnder).toStrictEqual([]);
  });
});

describe("encodePublicDocument", () => {
  it("strips internal fields", () => {
    const doc = makeDocument();
    const encoded = encodePublicDocument(doc);
    expect(encoded).toStrictEqual({
      id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      title: "City Budget FY 2025-2027",
      source: "https://example.com/budget.pdf",
      pageCount: 150,
      category: "irvine.finance.adopted-budget",
      meetingDate: "2025-06-10",
      transcriptNotice: null,
    });
    expect("tenantId" in encoded).toBe(false);
    expect("contentHash" in encoded).toBe(false);
    expect("metadata" in encoded).toBe(false);
    expect("format" in encoded).toBe(false);
  });

  it("carries the transcript notice only for categories ending in .transcript", () => {
    const transcript = encodePublicDocument(makeDocument({ category: "oakridge.council.transcript" }));
    expect(transcript.transcriptNotice).toBe(TRANSCRIPT_NOTICE);
    const minutes = encodePublicDocument(makeDocument({ category: "oakridge.council.minutes" }));
    expect(minutes.transcriptNotice).toBeNull();
  });

  it("encodes null meetingDate", () => {
    const doc = makeDocument({ meetingDate: null });
    const encoded = encodePublicDocument(doc);
    expect(encoded.meetingDate).toBeNull();
  });
});

describe("encodePublicDocumentPage", () => {
  it("encodes page number and content", () => {
    const page = makeDocumentPage();
    const encoded = encodePublicDocumentPage(page);
    expect(encoded).toStrictEqual({
      pageNumber: 1,
      content: "General Fund Overview\nThe city maintains a balanced budget...",
    });
  });
});

describe("encodePublicDocumentPagesResponse", () => {
  it("encodes document metadata and pages with pagination", () => {
    const doc = makeDocument();
    const pages = [makeDocumentPage()];
    const response = encodePublicDocumentPagesResponse(
      doc,
      pages,
      150,
      0,
      10,
      undefined,
    );
    expect(response.document.id).toBe("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    expect(response.pages).toHaveLength(1);
    expect(response.total).toBe(150);
    expect(response.offset).toBe(0);
    expect(response.limit).toBe(10);
    expect(response.redirectedFrom).toBe(undefined);
  });

  it("carries the superseded id when the read was redirected", () => {
    const response = encodePublicDocumentPagesResponse(
      makeDocument(),
      [makeDocumentPage()],
      150,
      0,
      10,
      "99999999-8888-7777-6666-555555555555",
    );
    expect(response.redirectedFrom).toBe("99999999-8888-7777-6666-555555555555");
  });
});

