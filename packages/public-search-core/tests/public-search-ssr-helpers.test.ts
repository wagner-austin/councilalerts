import { describe, expect, it } from "vitest";

import {
  escapeHtml,
  formatDate,
  renderSnippet,
  timestampedSourceUrl,
} from "../src/public-search-ssr.js";

describe("escapeHtml", () => {
  it("escapes the five HTML metacharacters", () => {
    expect(escapeHtml(`<script>"&'</script>`)).toBe(
      "&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;",
    );
  });

  it("returns plain text unchanged when there are no metacharacters", () => {
    expect(escapeHtml("plain text 123")).toBe("plain text 123");
  });

  it("escapes ampersand first so other replacements don't double-escape", () => {

    expect(escapeHtml("&<")).toBe("&amp;&lt;");
  });
});

describe("renderSnippet", () => {
  it("converts <<…>> markers to <mark> tags", () => {
    expect(renderSnippet("The <<budget>> overview")).toBe(
      "The <mark>budget</mark> overview",
    );
  });

  it("escapes HTML before converting markers (defense in depth)", () => {

    expect(renderSnippet("<<a>><script>")).toBe(
      "<mark>a</mark>&lt;script&gt;",
    );
  });

  it("leaves a snippet with no markers unchanged after escaping", () => {
    expect(renderSnippet("plain snippet")).toBe("plain snippet");
  });

  it("preserves multiple marks in a single snippet", () => {
    expect(renderSnippet("<<foo>> and <<bar>>")).toBe(
      "<mark>foo</mark> and <mark>bar</mark>",
    );
  });

  it("wraps a bare URL in a target=_blank anchor", () => {
    expect(renderSnippet("See https://example.com/foo for details")).toBe(
      'See <a href="https://example.com/foo" target="_blank" rel="noopener">https://example.com/foo</a> for details',
    );
  });

  it("strips trailing sentence punctuation from the anchor", () => {

    expect(renderSnippet("Read https://example.com/foo. Next sentence.")).toBe(
      'Read <a href="https://example.com/foo" target="_blank" rel="noopener">https://example.com/foo</a>. Next sentence.',
    );
  });

  it("preserves & in the URL across the escapeHtml pass (Granicus MetaViewer shape)", () => {

    expect(
      renderSnippet(
        "https://irvine.granicus.com/MetaViewer.php?view_id=73&event_id=2855&meta_id=187399",
      ),
    ).toBe(
      '<a href="https://irvine.granicus.com/MetaViewer.php?view_id=73&amp;event_id=2855&amp;meta_id=187399" target="_blank" rel="noopener">https://irvine.granicus.com/MetaViewer.php?view_id=73&amp;event_id=2855&amp;meta_id=187399</a>',
    );
  });

  it("strips FTS ``<<word>>`` markers from within a URL so href stays a canonical link", () => {

    expect(
      renderSnippet("Visit https://example.com/<<great>>-park/"),
    ).toBe(
      'Visit <a href="https://example.com/great-park/" target="_blank" rel="noopener">https://example.com/great-park/</a>',
    );
  });

  it("preserves ``<<word>>`` markers in non-URL prose around a URL", () => {

    expect(
      renderSnippet("<<great>> park https://example.com/foo"),
    ).toBe(
      '<mark>great</mark> park <a href="https://example.com/foo" target="_blank" rel="noopener">https://example.com/foo</a>',
    );
  });

  it("preserves newlines verbatim (the CSS layer handles pre-wrap rendering)", () => {

    expect(renderSnippet("Date: 2026-07-02\nType: Canceled")).toBe(
      "Date: 2026-07-02\nType: Canceled",
    );
  });
});

describe("formatDate", () => {
  it("formats a valid YYYY-MM-DD into 'Mon. D, YYYY'", () => {
    expect(formatDate("2026-06-09")).toBe("Jun. 9, 2026");
  });

  it("renders an empty string for null", () => {
    expect(formatDate(null)).toBe("");
  });

  it("renders every month label", () => {
    const expected: ReadonlyArray<readonly [string, string]> = [
      ["2026-01-01", "Jan. 1, 2026"],
      ["2026-02-01", "Feb. 1, 2026"],
      ["2026-03-01", "Mar. 1, 2026"],
      ["2026-04-01", "Apr. 1, 2026"],
      ["2026-05-01", "May. 1, 2026"],
      ["2026-06-01", "Jun. 1, 2026"],
      ["2026-07-01", "Jul. 1, 2026"],
      ["2026-08-01", "Aug. 1, 2026"],
      ["2026-09-01", "Sep. 1, 2026"],
      ["2026-10-01", "Oct. 1, 2026"],
      ["2026-11-01", "Nov. 1, 2026"],
      ["2026-12-01", "Dec. 1, 2026"],
    ];
    for (const [iso, label] of expected) {
      expect(formatDate(iso)).toBe(label);
    }
  });

  it("returns the raw string when the month is non-numeric", () => {

    expect(formatDate("not-a-date")).toBe("not-a-date");
  });

  it("returns the raw string when the month is out of range", () => {
    expect(formatDate("2026-13-01")).toBe("2026-13-01");
  });

  it("returns the raw string when the day is not numeric", () => {
    expect(formatDate("2026-06-xx")).toBe("2026-06-xx");
  });

  it("returns the raw string when there is no dash separator", () => {
    expect(formatDate("20260609")).toBe("20260609");
  });

  it("returns the raw string when there is only a single dash", () => {
    expect(formatDate("2026-0609")).toBe("2026-0609");
  });

  it("returns the raw string when the year segment is empty", () => {
    expect(formatDate("-06-09")).toBe("-06-09");
  });

  it("returns the raw string when the month segment is empty", () => {
    expect(formatDate("2026--09")).toBe("2026--09");
  });

  it("returns the raw string when the day segment is empty", () => {
    expect(formatDate("2026-06-")).toBe("2026-06-");
  });
});

describe("timestampedSourceUrl", () => {
  it("appends ?t=Ns to a YouTube URL with no existing query", () => {
    expect(
      timestampedSourceUrl("https://youtu.be/kMF1lxrFsmk", 100),
    ).toBe("https://youtu.be/kMF1lxrFsmk?t=96s");
  });

  it("appends &t=Ns to a YouTube URL that already has a query", () => {
    expect(
      timestampedSourceUrl(
        "https://www.youtube.com/watch?v=kMF1lxrFsmk",
        2428,
      ),
    ).toBe("https://www.youtube.com/watch?v=kMF1lxrFsmk&t=2424s");
  });

  it("subtracts the 4-second lead-in from the deep-link offset", () => {

    expect(
      timestampedSourceUrl("https://youtu.be/abc", 10),
    ).toBe("https://youtu.be/abc?t=6s");
  });

  it("returns the URL unchanged for non-YouTube sources", () => {

    expect(
      timestampedSourceUrl(
        "https://granicus.com/MediaPlayer.php?clip_id=99",
        500,
      ),
    ).toBe("https://granicus.com/MediaPlayer.php?clip_id=99");
  });

  it("returns the URL unchanged when deepLinkSeconds is null", () => {
    expect(
      timestampedSourceUrl("https://youtu.be/abc", null),
    ).toBe("https://youtu.be/abc");
  });

  it("returns the URL unchanged when the post-lead-in offset is zero or negative", () => {

    expect(
      timestampedSourceUrl("https://youtu.be/abc", 3),
    ).toBe("https://youtu.be/abc");
  });
});
