import { MeetingType } from "@councilalerts/public-portal";
import { MeetingLinkRole, PublicSearchSort } from "../src/archive-types.js";
import type { MeetingLink } from "../src/archive-types.js";
import { describe, expect, it } from "vitest";

import { renderSearchResultsHtml, resultsCountLine } from "../src/public-search-ssr-page.js";
import { TRANSCRIPT_NOTICE } from "../src/transcript-notice.js";
import type {
  PublicSearchGroupJson,
  PublicSearchHitJson,
  PublicSearchResponseJson,
} from "../src/public-search-types/hits.js";
import type {
  PublicSearchMeetingJson,
} from "../src/public-search-types/groups.js";

const JAN7_AGENDA = "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1989";
const JAN21_AGENDA = "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1990";

const JAN7: PublicSearchMeetingJson = {
  meetingId: 48742,
  date: "2025-01-07",
  meetingType: MeetingType.Regular,
  meetingName: "City Council - Successor Agency - Housing Authority on 2025-01-07 5:30 PM",
  jurisdiction: "fullerton",
  body: "council",
  jurisdictionLabel: "Fullerton",
  bodyLabel: "Council",
  meetingTypeLabel: "Regular meeting",
  agendaUrl: JAN7_AGENDA,
  videoUrl: "https://fullerton.granicus.com/player/clip/1989?view_id=2",
};

const APPROVED_AT: MeetingLink = {
  meetingId: 48741,
  date: "2025-01-21",
  meetingType: MeetingType.Regular,
  meetingName: "City Council - Successor Agency - Housing Authority on 2025-01-21 5:30 PM",
  jurisdiction: "fullerton",
  body: "council",
  role: MeetingLinkRole.Attachment,
  agendaItem: { id: 79705, number: "1.", title: "JANUARY 7, 2025 MEETING MINUTES" },
  agendaUrl: JAN21_AGENDA,
  videoUrl: null,
};

const RECORDED: MeetingLink = {
  ...APPROVED_AT,
  meetingId: 48742,
  date: "2025-01-07",
  meetingName: JAN7.meetingName,
  role: MeetingLinkRole.Minutes,
  agendaItem: null,
  agendaUrl: JAN7_AGENDA,
  videoUrl: JAN7.videoUrl,
};

function hit(overrides: Partial<PublicSearchHitJson>): PublicSearchHitJson {
  return {
    title: "Fullerton Council — January 7th, 2025 — Minutes",
    heading: "Minutes",
    agendaItem: null,
    documentId: "de12a4f1-0000-4000-8000-000000000001",
    pageNumber: 2,
    snippet: "<<housing>> element",
    rank: 0.05,
    category: "fullerton.council.minutes",
    source: "https://fullerton.granicus.com/MinutesViewer.php?clip_id=1989",
    firstPageTimestamp: "",
    deepLinkSeconds: null,
    meetingDate: "2025-01-07",
    meetingAgendaUrl: JAN7_AGENDA,
    meetings: [RECORDED, APPROVED_AT],
    jurisdictionLabel: "Fullerton",
    bodyLabel: "Council",
    docTypeLabel: "Minutes",
    alsoFiledUnder: [],
    items: [],
    matchingPages: [2, 5],
    matchingPageCount: 2,
    ...overrides,
  };
}

function page(groups: readonly PublicSearchGroupJson[], sort: PublicSearchSort): PublicSearchResponseJson {
  const matches = groups.reduce((sum, group) => sum + group.matchCount, 0);
  return {
    groups,
    coverageNotice: null,
    totalGroups: groups.length,
    totalMatches: matches,
    matchingDocuments: matches,
    matchingJurisdictions: 1,
    sort,
    wordsTooCommon: false,
    offset: 0,
    limit: 20,
    relaxedFacets: [],
  };
}

function card(html: string, index: number): string {
  const sections = html.split('<section class="meeting">').slice(1).map((rest) => rest.split("</section>")[0] ?? "");
  return sections[index] ?? "";
}

describe("renderSearchResultsHtml meeting cards", () => {
  it("heads a card with the meeting once and lists its matches under it", () => {
    const html = renderSearchResultsHtml("housing", page([{ meeting: JAN7, matchCount: 1, moreMatches: 0, matches: [hit({})] }], PublicSearchSort.Relevance));
    const first = card(html, 0);
    expect(first).toContain('<h2 class="meeting-title">Fullerton Council &middot; Regular meeting &middot; Jan. 7, 2025</h2>');
    expect(first).toContain(
      '<p class="meeting-meta">City Council - Successor Agency - Housing Authority on 2025-01-07 5:30 PM' +
        ` &middot; <a class="result-source" href="${JAN7_AGENDA.replace("&", "&amp;")}" rel="noopener" target="_blank">Open agenda &#8599;</a>` +
        ' &middot; <a class="result-source" href="https://fullerton.granicus.com/player/clip/1989?view_id=2" rel="noopener" target="_blank">Watch &#8599;</a></p>',
    );
    expect(first).toContain('<h3 class="result-title" title="Fullerton Council — January 7th, 2025 — Minutes">Minutes</h3>');

    expect(first.match(/Open agenda/g)).toHaveLength(1);
    expect(first).toContain('<p class="result-place">Matching pages 2, 5</p>');

    expect(first).toContain(
      '<p class="result-filed-under">Also in Jan. 21, 2025 City Council - Successor Agency - Housing Authority on 2025-01-21 5:30 PM (attachment, item 1.)</p>',
    );
    expect(first).not.toContain("more match");
  });

  it("names the item a match is filed under, its pages beyond the twenty listed, and the matches not shown", () => {
    const filed = hit({
      documentId: "de12a4f1-0000-4000-8000-000000000002",
      meetings: [APPROVED_AT],
      meetingAgendaUrl: JAN21_AGENDA,
      items: [{ id: 79705, number: "1.", title: "JANUARY 7, 2025 MEETING MINUTES" }, { id: 79706, number: null, title: "Closed Session" }],
      matchingPages: Array.from({ length: 20 }, (_, index) => index + 1),
      matchingPageCount: 22,
    });
    const meeting: PublicSearchMeetingJson = { ...JAN7, meetingId: 48741, date: "2025-01-21", agendaUrl: JAN21_AGENDA, videoUrl: null };
    const html = renderSearchResultsHtml("housing", page([{ meeting, matchCount: 5, moreMatches: 4, matches: [filed] }], PublicSearchSort.Relevance));
    const only = card(html, 0);
    expect(only).toContain(
      '<p class="result-place">Item 1. JANUARY 7, 2025 MEETING MINUTES &middot; Item: Closed Session &middot; ' +
        `Matching pages ${Array.from({ length: 20 }, (_, index) => String(index + 1)).join(", ")} (22 in all)</p>`,
    );
    expect(only).not.toContain("Watch");
    expect(only).not.toContain("Also in");
    expect(only).toContain('<p class="more-matches">4 more matches in this meeting</p>');
  });

  it("says one more match in the singular, and lists no pages for a listing with no words", () => {
    const listed = hit({ matchingPages: [], matchingPageCount: 0, meetings: [RECORDED] });
    const html = renderSearchResultsHtml("", page([{ meeting: JAN7, matchCount: 2, moreMatches: 1, matches: [listed] }], PublicSearchSort.Date));
    expect(card(html, 0)).toContain('<p class="more-matches">1 more match in this meeting</p>');
    expect(card(html, 0)).not.toContain("result-place");
  });

  it("keeps a match's own agenda link when its date's agenda is not the card's", () => {
    const html = renderSearchResultsHtml("housing", page([{ meeting: JAN7, matchCount: 1, moreMatches: 0, matches: [hit({ meetingAgendaUrl: JAN21_AGENDA })] }], PublicSearchSort.Relevance));
    expect(card(html, 0).match(/Open agenda/g)).toHaveLength(2);
  });

  it("renders a regular and a special meeting of one body on one day as two cards", () => {
    const special: PublicSearchMeetingJson = { ...JAN7, meetingId: 48743, meetingType: MeetingType.Special, meetingTypeLabel: "Special meeting", meetingName: "Special Meeting" };
    const html = renderSearchResultsHtml("housing", page([
      { meeting: JAN7, matchCount: 1, moreMatches: 0, matches: [hit({})] },
      { meeting: special, matchCount: 1, moreMatches: 0, matches: [hit({ documentId: "de12a4f1-0000-4000-8000-000000000003" })] },
    ], PublicSearchSort.Relevance));
    expect(html.match(/<section class="meeting">/g)).toHaveLength(2);
    expect(card(html, 0)).toContain("Regular meeting &middot; Jan. 7, 2025");
    expect(card(html, 1)).toContain("Special meeting &middot; Jan. 7, 2025");

    expect(card(html, 1)).toContain(
      `<p class="result-filed-under">Also in Jan. 7, 2025 ${JAN7.meetingName} (minutes); ` +
        "Jan. 21, 2025 City Council - Successor Agency - Housing Authority on 2025-01-21 5:30 PM (attachment, item 1.)</p>",
    );
  });

  it("names another meeting's item by its title when the agenda prints no number", () => {
    const unnumbered: MeetingLink = { ...APPROVED_AT, agendaItem: { id: 79706, number: null, title: "Closed Session" } };
    const html = renderSearchResultsHtml("housing", page([{ meeting: JAN7, matchCount: 1, moreMatches: 0, matches: [hit({ meetings: [RECORDED, unnumbered] })] }], PublicSearchSort.Relevance));
    expect(card(html, 0)).toContain("5:30 PM (attachment, item Closed Session)</p>");
  });

  it("links no agenda or recording a meeting names by an unsafe scheme", () => {
    const unsafe: PublicSearchMeetingJson = { ...JAN7, agendaUrl: "javascript:alert(1)", videoUrl: "data:text/html,x" };
    const html = renderSearchResultsHtml("housing", page([{ meeting: unsafe, matchCount: 1, moreMatches: 0, matches: [hit({ meetingAgendaUrl: null })] }], PublicSearchSort.Relevance));
    expect(card(html, 0)).toContain(`<p class="meeting-meta">${JAN7.meetingName}</p>`);
    expect(html).not.toContain("javascript:");
  });

  it("puts a document bound to no meeting on a card with no heading, its title the h2", () => {
    const loose = hit({ meetings: [], meetingAgendaUrl: null, items: [] });
    const html = renderSearchResultsHtml("housing", page([{ meeting: null, matchCount: 1, moreMatches: 0, matches: [loose] }], PublicSearchSort.Relevance));
    expect(card(html, 0)).not.toContain("meeting-title");
    expect(card(html, 0)).toContain('<h2 class="result-title"');
  });

  it("places the automatic-transcript notice above the snippet only for .transcript categories", () => {
    const transcript = hit({ category: "oakridge.council.transcript", docTypeLabel: "Transcript" });
    const minutes = hit({ category: "oakridge.council.minutes", docTypeLabel: "Minutes" });
    const html = renderSearchResultsHtml("housing", page([
      { meeting: JAN7, matchCount: 2, moreMatches: 0, matches: [transcript, minutes] },
    ], PublicSearchSort.Relevance));
    const articles = html.match(/<article class="result">[\s\S]*?<\/article>/g) ?? [];
    expect(articles).toHaveLength(2);
    const noticeMarkup = `<p class="transcript-notice">${TRANSCRIPT_NOTICE.replace("'", "&#39;")}</p>`;
    expect(articles[0]).toContain(noticeMarkup);
    expect(articles[0]!.indexOf(noticeMarkup)).toBeLessThan(articles[0]!.indexOf('<p class="result-snippet">'));
    expect(articles[1]).not.toContain("transcript-notice");
  });
});

describe("the card stylesheet", () => {
  it("frames a meeting as the card, rules off each match under its heading, and dims the count of the rest", () => {
    const html = renderSearchResultsHtml("housing", page([], PublicSearchSort.Relevance));
    for (const rule of [
      ".meeting {\n  background: var(--card-bg); border: 1px solid var(--card-border);\n  border-radius: 10px; padding: 1.4rem 1.6rem; margin-bottom: 1rem;\n}",
      ".meeting-title { font-size: 1.25rem; font-weight: 700; margin-bottom: 0.3rem; }",
      ".meeting-meta { color: var(--fg-muted); font-size: 0.9rem; }",
      ".result { border-top: 1px solid var(--card-border); padding-top: 0.9rem; margin-top: 0.9rem; }",

      ".meeting > .result:first-child { border-top: none; padding-top: 0; margin-top: 0; }",
      ".result-place { color: var(--fg); font-size: 0.9rem; margin-bottom: 0.5rem; }",
      ".more-matches { color: var(--fg-muted); font-size: 0.9rem; margin-top: 0.9rem; }",
    ]) {
      expect(html).toContain(rule);
    }
  });
});

describe("resultsCountLine for a bounded listing", () => {
  it("says the newest are listed when a date order lists fewer than matched", () => {
    const bounded = { ...page([], PublicSearchSort.Date), totalMatches: 1000, matchingDocuments: 67239 };
    expect(resultsCountLine(bounded, "&ldquo;budget&rdquo;")).toBe(
      "67,239 matching documents for &ldquo;budget&rdquo;; the 1,000 newest are listed",
    );
    expect(resultsCountLine({ ...bounded, sort: PublicSearchSort.Relevance }, "x")).toBe(
      "67,239 matching documents for x; the 1,000 most relevant among the newest matches are listed",
    );
  });

  it("marks a capped broad multi-word count with a plus sign", () => {
    const capped = {
      ...page([], PublicSearchSort.Date),
      totalMatches: 314,
      matchingDocuments: 314,
      matchingDocumentsCapped: true,
    };
    expect(resultsCountLine(capped, "&ldquo;rent control&rdquo;")).toBe(
      "314+ matching documents for &ldquo;rent control&rdquo;",
    );
    expect(
      resultsCountLine({ ...capped, sort: PublicSearchSort.Relevance }, "&ldquo;rent control&rdquo;"),
    ).toBe(
      "314+ matching documents for &ldquo;rent control&rdquo; (ranked from the newest candidates)",
    );
  });
});
