import { describe, expect, it } from "vitest";
import { PublicSearchSort } from "../src/archive-types.js";
import { PORTAL_CANONICAL_ORIGIN, PORTAL_NAME } from "@councilalerts/shared";

import {
  renderSearchResultsHtml,
  resultsCountLine,
} from "../src/public-search-ssr-page.js";
import type {
  PublicSearchHitJson,
  PublicSearchResponseJson,
} from "../src/public-search-types/hits.js";

function makeHit(overrides?: Partial<PublicSearchHitJson>): PublicSearchHitJson {
  return {
    title: "Council Agenda Item 6.4",
    heading: "Council Agenda Item 6.4",
    agendaItem: null,
    documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    pageNumber: 12,
    snippet: "The <<General Fund>> balance is $42M",
    rank: 0.0346,
    category: "irvine.council.staff-report",
    source: "https://granicus.com/MetaViewer.php?meta_id=12345",
    firstPageTimestamp: "",
    deepLinkSeconds: null,
    meetingDate: "2026-06-09",
    meetingAgendaUrl: "https://granicus.com/AgendaViewer.php?event_id=99",
    meetings: [],
    jurisdictionLabel: "Irvine",
    bodyLabel: "Council",
    docTypeLabel: "Staff Report",
    alsoFiledUnder: [],
    items: [],
    matchingPages: [12],
    matchingPageCount: 1,
    ...overrides,
  };
}

function makeResponse(
  hits: readonly PublicSearchHitJson[],
  total?: number,
  relaxedFacets: readonly string[] = [],
  matchingDocuments?: number,
  wordsTooCommon = false,
): PublicSearchResponseJson {
  const pageable = total ?? hits.length;
  return {
    groups: hits.map((hit) => ({ meeting: null, matchCount: 1, moreMatches: 0, matches: [hit] })),
    coverageNotice: null,
    totalGroups: pageable,
    totalMatches: pageable,
    matchingDocuments: matchingDocuments ?? pageable,
    matchingJurisdictions: hits.length === 0 ? 0 : 1,
    sort: PublicSearchSort.Relevance,
    wordsTooCommon,
    offset: 0,
    limit: 20,
    relaxedFacets,
  };
}

describe("renderSearchResultsHtml", () => {
  it.each([
    "javascript:alert(document.domain)", "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)",
    "file:///etc/passwd", "ftp://example.com/file", "httpx://example.com",
    "http://", "/relative-source", "//example.com/source",
  ])("does not emit source or agenda anchors for %s", (url) => {
    const html = renderSearchResultsHtml("budget", makeResponse([
      makeHit({ source: url, meetingAgendaUrl: url }),
    ]));
    expect(html).not.toContain('class="result-source"');
    expect(html).toContain("Council Agenda Item 6.4");
    expect(html).toContain("The <mark>General Fund</mark> balance is $42M");
  });

  it.each(["http://example.com/source", "https://example.com/source", "HTTPS://example.com/source"])(
    "retains both source and agenda anchors for %s", (url) => {
      const html = renderSearchResultsHtml("budget", makeResponse([
        makeHit({ source: url, meetingAgendaUrl: url }),
      ]));
      expect(html.match(/class="result-source"/g)).toHaveLength(2);
      expect(html).toContain(`href="${url}" rel="noopener" target="_blank"`);
    },
  );

  it("explains unavailable coverage and escapes the explanation", () => {
    const html = renderSearchResultsHtml("Brea", {
      ...makeResponse([]),
      coverageNotice: "Records for Brea <test> are not published on this search portal.",
    });
    expect(html).toContain('class="coverage-notice"');
    expect(html).toContain("Records for Brea &lt;test&gt; are not published");
  });
  it("renders a complete HTML document with the result inline", () => {
    const html = renderSearchResultsHtml("calpers", makeResponse([makeHit()]));
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html.endsWith("</html>")).toBe(true);
    expect(html).toContain("<title>Search: calpers");
    expect(html).toContain("Council Agenda Item 6.4");
    expect(html).toContain("Irvine");
    expect(html).toContain("Council");
    expect(html).toContain("Staff Report");
    expect(html).toContain("Jun. 9, 2026");
    expect(html).toContain("Page 12");
    expect(html).toContain("<mark>General Fund</mark>");
    expect(html).toContain("https://granicus.com/MetaViewer.php?meta_id=12345");
  });

  it("applies ``white-space: pre-wrap`` to .result-snippet so multi-line synthesized agenda headers render with line breaks", () => {

    const html = renderSearchResultsHtml(
      "calpers",
      makeResponse([makeHit()]),
    );
    expect(html).toContain(
      ".result-snippet { color: var(--fg); line-height: 1.6; white-space: pre-wrap; }",
    );
  });

  it("emits text/html-compatible attributes (charset, viewport, canonical)", () => {
    const html = renderSearchResultsHtml(
      "calpers",
      makeResponse([makeHit()]),
    );
    expect(html).toContain('<meta charset="UTF-8">');
    expect(html).toContain("viewport");

    expect(html).toContain(
      `<link rel="canonical" href="${PORTAL_CANONICAL_ORIGIN}/ai?q=calpers">`,
    );
    expect(html).toContain(`<title>Search: calpers &mdash; ${PORTAL_NAME}</title>`);
    expect(html).toContain(`<h1><a href="/">${PORTAL_NAME}</a></h1>`);
  });

  it("renders a no-results message when total is zero", () => {
    const html = renderSearchResultsHtml(
      "no-match-query",
      makeResponse([], 0),
    );
    expect(html).toContain("No results found");
    expect(html).toContain("no-match-query");
    expect(html).not.toContain("too common");
  });

  it("says the words are too common when every word was a stopword", () => {
    const html = renderSearchResultsHtml("most", makeResponse([], 0, [], 0, true));
    expect(html).toContain(
      "No results for &ldquo;most&rdquo;: every word is too common to search on. Try more specific words.",
    );
    expect(html).not.toContain("No results found");
  });

  it("emits no widening notice on an ordinary search", () => {

    const html = renderSearchResultsHtml("sober living", makeResponse([makeHit()], 1));
    expect(html).not.toContain('class="relaxed-notice"');
    expect(html).not.toContain("used as a filter");
  });

  it("says so when the results answer a wider question than the one asked", () => {

    const html = renderSearchResultsHtml(
      "sober living staff report",
      makeResponse([makeHit()], 14, ["staff report"]),
    );
    expect(html).toContain('class="relaxed-notice"');
    expect(html).toContain("&ldquo;staff report&rdquo;");
    expect(html).toContain("was used as a filter");
    expect(html).toContain("searched as ordinary words instead");
  });

  it("pluralises the widening notice across several relaxed facets", () => {
    const html = renderSearchResultsHtml(
      "irvine video",
      makeResponse([makeHit()], 3, ["irvine", "video"]),
    );
    expect(html).toContain("&ldquo;irvine&rdquo;, &ldquo;video&rdquo;");
    expect(html).toContain("were used as a filter");
    expect(html).toContain("they were searched");
  });

  it("shows the widening notice even when the wider search also found nothing", () => {

    const html = renderSearchResultsHtml("irvine video", makeResponse([], 0, ["video"]));
    expect(html).toContain('class="relaxed-notice"');
    expect(html).toContain("No results found");
  });

  it("escapes a relaxed facet rather than trusting it as markup", () => {
    const html = renderSearchResultsHtml(
      "x",
      makeResponse([], 0, ['<script>alert("x")</script>']),
    );
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
  });

  it("leads the count with the documents that matched, then the most relevant listed", () => {

    const html = renderSearchResultsHtml(
      "budget",
      makeResponse([makeHit()], 1057, [], 25578),
    );
    expect(html).toContain(
      '<p class="results-meta">25,578 matching documents for &ldquo;budget&rdquo;; the 1,057 most relevant among the newest matches are listed</p>',
    );
    expect(html).not.toContain("1057 results");
  });

  it("states the matching documents alone when every one is listed", () => {
    const html = renderSearchResultsHtml("x", makeResponse([makeHit()], 3, [], 3));
    expect(html).toContain('<p class="results-meta">3 matching documents for &ldquo;x&rdquo;</p>');
    expect(html).not.toContain("most relevant");
    expect(resultsCountLine(makeResponse([], 0, [], 0), "y")).toBe("0 matching documents for y");
  });

  it("uses the singular 'document' when one matched", () => {
    expect(resultsCountLine(makeResponse([makeHit()], 1), "x")).toBe("1 matching document for x");
  });

  it("leads a card with its heading, the whole title as its tooltip, and the item in the meta line", () => {
    const html = renderSearchResultsHtml("contract", makeResponse([
      makeHit({
        title: "Irvine Council — June 9th, 2026 — Item 6.4: Award a <contract>",
        heading: "Award a <contract>",
        agendaItem: "6.4",
      }),
    ]));
    expect(html).toContain(
      '<h2 class="result-title" title="Irvine Council — June 9th, 2026 — Item 6.4: Award a &lt;contract&gt;">Award a &lt;contract&gt;</h2>',
    );
    expect(html).toContain(" · Jun. 9, 2026 · Item 6.4\n · Page 12");
  });

  it("holds a card's heading to two lines in the page's own styles", () => {

    const html = renderSearchResultsHtml("x", makeResponse([makeHit()]));
    expect(html).toContain(
      [
        ".result-title {",
        "  font-size: 1.15rem; font-weight: 600; margin-bottom: 0.4rem;",
        "  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;",
        "  line-clamp: 2; overflow: hidden;",
        "}",
      ].join("\n"),
    );
  });

  it("names no item in the meta line of a hit whose title names none", () => {
    const html = renderSearchResultsHtml("x", makeResponse([makeHit()]));
    expect(html).toContain(" · Jun. 9, 2026\n · Page 12");
    expect(html).not.toContain(" · Item ");
  });

  it("escapes a malicious query in the page title and search input", () => {
    const html = renderSearchResultsHtml(
      `"><script>alert(1)</script>`,
      makeResponse([], 0),
    );
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("omits the date chip when a result has no meetingDate", () => {

    const html = renderSearchResultsHtml(
      "x",
      makeResponse([makeHit({ meetingDate: null })]),
    );

    expect(html).toContain("Page 12");
    expect(html).not.toContain("Jun.");
  });

  it("appends ?t=Ns to a YouTube source when deepLinkSeconds is present", () => {
    const html = renderSearchResultsHtml(
      "council transcript",
      makeResponse([
        makeHit({
          category: "irvine.council.transcript",
          source: "https://www.youtube.com/watch?v=kMF1lxrFsmk",
          deepLinkSeconds: 2428,
          firstPageTimestamp: "00:38:41",
          docTypeLabel: "Transcript",
        }),
      ]),
    );
    expect(html).toContain(
      "https://www.youtube.com/watch?v=kMF1lxrFsmk&amp;t=2424s",
    );
  });

  it("renders an Open source link with rel=noopener and target=_blank", () => {
    const html = renderSearchResultsHtml("x", makeResponse([makeHit()]));
    expect(html).toContain('rel="noopener"');
    expect(html).toContain('target="_blank"');
  });

  it("renders a search form that submits back to / via GET (so the round-trip stays on SSR)", () => {
    const html = renderSearchResultsHtml("budget", makeResponse([]));
    expect(html).toContain('<form class="search-box" action="/" method="get">');
    expect(html).toContain('name="q"');
    expect(html).toContain('value="budget"');
  });

  it("renders footer links to /api/search JSON, /llms.txt, /api/docs, and the SPA homepage", () => {
    const html = renderSearchResultsHtml("budget", makeResponse([]));
    expect(html).toContain('href="/api/search?q=budget"');
    expect(html).toContain('href="/llms.txt"');
    expect(html).toContain('href="/api/docs"');
    expect(html).toContain('href="/"');
  });

  it("truncates a very long query in the displayed metadata", () => {
    const longQuery = "x".repeat(200);
    const html = renderSearchResultsHtml(longQuery, makeResponse([]));
    expect(html).toContain("…");

    const titleIdx = html.indexOf("<title>");
    const titleEnd = html.indexOf("</title>");
    const titleSlice = html.slice(titleIdx, titleEnd);
    expect(titleSlice.includes(longQuery)).toBe(false);
  });

  it("omits the source link when the hit's source URL is empty", () => {
    const html = renderSearchResultsHtml(
      "x",
      makeResponse([makeHit({ source: "" })]),
    );
    expect(html).not.toContain("Open source");
  });

  it("omits the source link for pseudo-scheme sources but keeps the agenda backlink", () => {

    const html = renderSearchResultsHtml(
      "x",
      makeResponse([
        makeHit({
          source: "agenda-synthesis://irvine/council/2026-06-23",
          meetingAgendaUrl:
            "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7399",
        }),
      ]),
    );
    expect(html).not.toContain("Open source");
    expect(html).toContain("Open agenda");
    expect(html).toContain(
      "https://irvine.granicus.com/AgendaViewer.php?view_id=68&amp;clip_id=7399",
    );
  });

  it("says which other bodies a joint-meeting document is filed under", () => {

    const html = renderSearchResultsHtml(
      "flock safety",
      makeResponse([
        makeHit({
          category: "irvine.council.attachment",
          bodyLabel: "Council",
          docTypeLabel: "Attachment",
          alsoFiledUnder: [
            {
              category: "irvine.great-park.attachment",
              jurisdictionLabel: "Irvine",
              bodyLabel: "Great Park",
              docTypeLabel: "Attachment",
            },
            {
              category: "irvine.great-park.agenda",
              jurisdictionLabel: "Irvine",
              bodyLabel: "Great Park",
              docTypeLabel: "Agenda",
            },
          ],
        }),
      ]),
    );
    expect(html).toContain(
      '<p class="result-filed-under">Also filed under Irvine Great Park (Attachment), Irvine Great Park (Agenda)</p>',
    );
  });

  it("renders no filed-under line for an ordinary single-label document", () => {
    const html = renderSearchResultsHtml("calpers", makeResponse([makeHit()]));
    expect(html).not.toContain('<p class="result-filed-under">');
    expect(html).not.toContain("Also filed under");
  });

  it("escapes a secondary label rather than trusting it as markup", () => {
    const html = renderSearchResultsHtml(
      "x",
      makeResponse([
        makeHit({
          alsoFiledUnder: [
            {
              category: "irvine.great-park.attachment",
              jurisdictionLabel: "<b>Irvine</b>",
              bodyLabel: "Great Park",
              docTypeLabel: "Attachment",
            },
          ],
        }),
      ]),
    );
    expect(html).toContain("&lt;b&gt;Irvine&lt;/b&gt; Great Park (Attachment)");
    expect(html).not.toContain("<b>Irvine</b>");
  });

  it("titles a filter-only listing as a browse page and names the filters as its subject", () => {
    const html = renderSearchResultsHtml("", makeResponse([makeHit()], 3));
    expect(html).toContain(`<title>Browse &mdash; ${PORTAL_NAME}</title>`);
    expect(html).toContain("3 matching documents for the selected filters");
    expect(html).not.toContain("&ldquo;&rdquo;");
  });

  it("says no results for the selected filters when a filter-only listing is empty", () => {
    const html = renderSearchResultsHtml("", makeResponse([], 0));
    expect(html).toContain("No results found for the selected filters.");
  });
});
