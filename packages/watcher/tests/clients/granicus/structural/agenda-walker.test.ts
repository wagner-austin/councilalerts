import { TITLE_MAX_LENGTH } from "../../../../src/clients/printed-text.js";
import {
  describe,
  expect,
  it,
} from "vitest";

import { extractItemsFromHtml } from "../../../../src/clients/granicus/agenda-walker.js";
import {
  BAD_NUMBER_HTML,
  EMPTY_HTML,
  EMPTY_TITLE_HTML,
  ITEM_NO_ACTION_HTML,
  ITEM_WITH_DASH_ACTION_HTML,
  LINK_WITHOUT_HREF_HTML,
  LONG_TITLE_HTML,
  NON_METAVIEWER_LINK_HTML,
  NO_BODY_HTML,
  NO_TABLE_PARENT_HTML,
  NO_TITLE_CELL_HTML,
  SAMPLE_AGENDA_HTML,
  STRONG_NON_SECTION_HTML,
  TEXT_NODE_BETWEEN_HTML,
  makeAttachmentHtml,
  makeItemHtml,
} from "./_harness.js";

describe("extractItemsFromHtml", () => {
  it("extracts numbered agenda items in document order", () => {
    const results = extractItemsFromHtml(SAMPLE_AGENDA_HTML, "https://irvine.granicus.com");
    const numbers = results.map((item) => item.number);
    expect(numbers).toEqual(["1.1", "1.2", "1.3", "2.1"]);
  });

  it("assigns sections from preceding section headers", () => {
    const results = extractItemsFromHtml(SAMPLE_AGENDA_HTML, "https://irvine.granicus.com");
    const itemMap = new Map(results.map((item) => [item.number, item]));
    expect(itemMap.get("1.1")?.section).toMatch(/CONSENT/);
    expect(itemMap.get("2.1")?.section).toMatch(/HEARING/);
  });

  it("extracts action keywords per item", () => {
    const results = extractItemsFromHtml(SAMPLE_AGENDA_HTML, "https://irvine.granicus.com");
    const itemMap = new Map(results.map((item) => [item.number, item]));
    expect(itemMap.get("1.1")?.action).toBe("Approve");
    expect(itemMap.get("1.2")?.action).toBe("Adopt");
    expect(itemMap.get("1.3")?.action).toBe("Receive and file");
    expect(itemMap.get("2.1")?.action).toBe("Consider");
  });

  it("extracts MetaViewer attachments and classifies them as staff_report", () => {
    const results = extractItemsFromHtml(SAMPLE_AGENDA_HTML, "https://irvine.granicus.com");
    const attachments = results.flatMap((item) => [...item.attachments]);
    expect(attachments).toHaveLength(2);
    for (const a of attachments) {
      expect(a.attachmentType).toBe("staff_report");
      expect(a.url).toMatch(/MetaViewer/);
    }
  });

  it("returns empty for HTML with no agenda items", () => {
    expect(extractItemsFromHtml(EMPTY_HTML, "https://irvine.granicus.com")).toHaveLength(0);
  });

  it("returns empty for an empty HTML string", () => {
    expect(extractItemsFromHtml(NO_BODY_HTML, "https://irvine.granicus.com")).toHaveLength(0);
  });

  it("handles an item with no ACTION clause (action=null)", () => {
    const results = extractItemsFromHtml(ITEM_NO_ACTION_HTML, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.action).toBe(null);
  });

  it("parses an action with a leading dash", () => {
    const results = extractItemsFromHtml(ITEM_WITH_DASH_ACTION_HTML, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.action).toBe("Adopt");
  });

  it("truncates long titles", () => {
    const results = extractItemsFromHtml(LONG_TITLE_HTML, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.title.length).toBe(TITLE_MAX_LENGTH);
  });

  it("skips numberspace cells whose text is not a valid item number", () => {
    expect(extractItemsFromHtml(BAD_NUMBER_HTML, "https://irvine.granicus.com")).toHaveLength(0);
  });

  it("extracts blockquote-format items from a commission archive with no td.numberspace", () => {

    const html =
      "<strong>CONSENT CALENDAR</strong>" +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=42&meta_id=1">1. Mill Pilot Program</a></div></blockquote>' +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=42&meta_id=2">2. MINUTES</a></div></blockquote>';
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results).toHaveLength(2);
    expect(results[0]?.number).toBe("1");
    expect(results[0]?.title).toBe("Mill Pilot Program");

    expect(results[0]?.section).toBeNull();
    expect(results[1]?.section).toBeNull();
    expect(results[0]?.attachments).toHaveLength(1);
    expect(results[0]?.attachments[0]?.url).toContain("meta_id=1");
    expect(results[1]?.number).toBe("2");
    expect(results[1]?.title).toBe("MINUTES");
  });

  it("classifies blockquote attachments by TITLE keyword, not by item number (regression: classifyAttachment(title, href) -- 2026-06-06 audit)", () => {

    const html =
      "<strong>NEW BUSINESS</strong>" +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=2470&meta_id=157038">1. PowerPoint Item</a></div></blockquote>' +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=2470&meta_id=157040">2. Presentation Slides</a></div></blockquote>' +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=2470&meta_id=157042">3. Resolution Authorising X</a></div></blockquote>' +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=2470&meta_id=157044">4. Correspondence Letter</a></div></blockquote>' +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=2470&meta_id=157046">5. Item Without Format Keyword</a></div></blockquote>';
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results).toHaveLength(5);
    expect(results[0]?.attachments[0]?.attachmentType).toBe("presentation");
    expect(results[1]?.attachments[0]?.attachmentType).toBe("presentation");
    expect(results[2]?.attachments[0]?.attachmentType).toBe("resolution");
    expect(results[3]?.attachments[0]?.attachmentType).toBe("correspondence");

    expect(results[4]?.attachments[0]?.attachmentType).toBe("staff_report");
  });

  it("extracts blockquote items with parenthesis numbering (CSC-style '1) Title')", () => {
    const html =
      "<strong>COMMISSION BUSINESS</strong>" +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=7255&meta_id=180001">1) CONSIDERATION OF A REQUEST TO DISCUSS THE FORMATION OF AN AD HOC SUBCOMMITTEE</a></div></blockquote>' +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=7309&meta_id=180002">2) COMMUNITY DEVELOPMENT BLOCK GRANT FUNDING RECOMMENDATIONS</a></div></blockquote>' +
      '<blockquote><div><a href="https://irvine.granicus.com/MetaViewer.php?event_id=7309&meta_id=180003">3) ATHLETIC FACILITY RESERVATION POLICY UPDATES</a></div></blockquote>';
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results).toHaveLength(3);
    expect(results[0]?.number).toBe("1");
    expect(results[0]?.title).toBe(
      "CONSIDERATION OF A REQUEST TO DISCUSS THE FORMATION OF AN AD HOC SUBCOMMITTEE",
    );
    expect(results[1]?.number).toBe("2");
    expect(results[2]?.number).toBe("3");
  });

  it("extracts table-format items with parenthesis numbering in td.numberspace (CSC live agenda)", () => {
    const html =
      "<strong>COMMISSION BUSINESS</strong>" +
      makeItemHtml("1)", "CONSIDERATION OF A REQUEST BY COMMISSIONER BHAT", "Discuss establishing an ad hoc subcommittee.") +
      makeAttachmentHtml("Staff Report", "180313");
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.number).toBe("1");
    expect(results[0]?.title).toMatch(/^CONSIDERATION OF A REQUEST BY COMMISSIONER BHAT/);
    expect(results[0]?.attachments).toHaveLength(1);
    expect(results[0]?.attachments[0]?.attachmentType).toBe("staff_report");
  });

  it("skips blockquote MetaViewer links whose text doesn't match the 'N. Title' pattern", () => {

    const html =
      "<strong>CONSENT</strong>" +
      '<blockquote><div><a href="https://x.com/MetaViewer.php?id=1">NO STAFF REPORT</a></div></blockquote>' +
      '<blockquote><div><a href="https://x.com/MetaViewer.php?id=2">1. Real Item</a></div></blockquote>';
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");

    expect(results.map((item) => [item.number, item.attachments.map((a) => a.title)])).toEqual([
      ["1", ["Real Item"]],
      ["CONSENT", ["NO STAFF REPORT"]],
    ]);
  });

  it("rejects blockquote links whose text trim-collapses to just the number-and-dot prefix (no title content)", () => {

    const html =
      "<strong>CONSENT</strong>" +
      '<blockquote><div><a href="https://x.com/MetaViewer.php?id=1">1.    </a></div></blockquote>';
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");

    expect(results.map((item) => [item.number, item.title, item.section, item.attachments.map((a) => a.url)])).toEqual([
      ["", "CONSENT", null, ["https://x.com/MetaViewer.php?id=1"]],
    ]);
  });

  it("keeps the documents under no heading on their holder when the page numbers no link", () => {
    const html =
      '<blockquote><div><a href="https://x.com/MetaViewer.php?id=1">Agenda</a></div></blockquote>' +
      "<strong>BUDGET WORKSHOP</strong>" +
      '<blockquote><div><a href="https://x.com/MetaViewer.php?id=2">Staff Report</a></div></blockquote>';
    const results = extractItemsFromHtml(html, "https://lagunabeachcity.granicus.com");
    expect(results.map((item) => [item.number, item.title, item.section, item.attachments.map((a) => a.title)])).toEqual([
      ["Attachments without a section heading", "Attachments without a section heading", null, ["Agenda"]],
      ["", "BUDGET WORKSHOP", null, ["Staff Report"]],
    ]);
  });

  it("truncates blockquote-format titles at TITLE_MAX_LENGTH", () => {

    const longTitle = "A".repeat(TITLE_MAX_LENGTH + 50);
    const html =
      "<strong>CONSENT</strong>" +
      `<blockquote><div><a href="https://x.com/MetaViewer.php?id=1">1. ${longTitle}</a></div></blockquote>`;
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.title.length).toBe(TITLE_MAX_LENGTH);
  });

  it("does not promote a non-section-header strong tag to currentSection in blockquote format", () => {

    const html =
      "<strong>City of Irvine — Banner</strong>" +
      '<blockquote><div><a href="https://x.com/MetaViewer.php?id=1">1. Pre-section item</a></div></blockquote>';
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.section).toBeNull();
  });

  it("accepts the commission single-integer item number scheme (e.g. '1.', '2.')", () => {

    const html =
      "<strong>CONSENT CALENDAR</strong>" +
      "<table><tbody><tr>" +
      '<td class="numberspace">1.</td>' +
      "<td>Item Title One</td>" +
      "</tr></tbody></table>" +
      "<blockquote></blockquote>" +
      "<table><tbody><tr>" +
      '<td class="numberspace">2.</td>' +
      "<td>Item Title Two</td>" +
      "</tr></tbody></table>" +
      "<blockquote></blockquote>";
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results.map((r) => r.number)).toEqual(["1", "2"]);
    expect(results[0]?.title).toBe("Item Title One");
    expect(results[1]?.title).toBe("Item Title Two");
  });

  it("skips items without a sibling title cell", () => {
    expect(extractItemsFromHtml(NO_TITLE_CELL_HTML, "https://irvine.granicus.com")).toHaveLength(0);
  });

  it("skips items with empty title text", () => {
    expect(extractItemsFromHtml(EMPTY_TITLE_HTML, "https://irvine.granicus.com")).toHaveLength(0);
  });

  it("skips MetaViewer links without href in the attachment blockquote", () => {
    const results = extractItemsFromHtml(LINK_WITHOUT_HREF_HTML, "https://irvine.granicus.com");
    const attachments = results.flatMap((i) => [...i.attachments]);
    expect(attachments).toHaveLength(1);
    expect(attachments[0]?.url).toMatch(/MetaViewer/);
  });

  it("holds a hosted PDF its attachment blockquote links, as the page's list of documents counts it", () => {
    const results = extractItemsFromHtml(NON_METAVIEWER_LINK_HTML, "https://irvine.granicus.com");
    expect(results.map((item) => [item.number, item.attachments.map((attachment) => attachment.url)])).toEqual([
      ["9.1", ["https://example.com/other.pdf"]],
    ]);
  });

  it("creates items but no attachments when there is no parent table", () => {
    const results = extractItemsFromHtml(NO_TABLE_PARENT_HTML, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.number).toBe("10.1");
    expect(results[0]?.attachments).toHaveLength(0);
  });

  it("sets description=null on every item (Granicus has no description column)", () => {
    const results = extractItemsFromHtml(SAMPLE_AGENDA_HTML, "https://irvine.granicus.com");
    for (const item of results) {
      expect(item.description).toBe(null);
    }
  });

  it("leaves section=null on an item with no preceding section header", () => {
    const results = extractItemsFromHtml(ITEM_NO_ACTION_HTML, "https://irvine.granicus.com");
    expect(results[0]?.section).toBe(null);
  });

  it("walks past text nodes between the item table and the blockquote", () => {
    const results = extractItemsFromHtml(TEXT_NODE_BETWEEN_HTML, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.number).toBe("11.1");
    expect(results[0]?.attachments).toHaveLength(1);
    expect(results[0]?.attachments[0]?.url).toMatch(/MetaViewer/);
  });

  it("treats any <strong> outside a <td> as the heading, whatever it says", () => {

    const results = extractItemsFromHtml(STRONG_NON_SECTION_HTML, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.section).toBe("Some Bold Text That Is Not A Section");
  });

  it("ignores an empty <strong> tag entirely", () => {
    const html = "<html><body>" +
      "<div><strong></strong></div>" +
      makeItemHtml("13.1", "AFTER EMPTY STRONG") +
      "</body></html>";
    const results = extractItemsFromHtml(html, "https://irvine.granicus.com");
    expect(results).toHaveLength(1);
    expect(results[0]?.section).toBe(null);
  });
});

