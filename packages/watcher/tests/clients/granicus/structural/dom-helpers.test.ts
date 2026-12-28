import {
  describe,
  expect,
  it,
} from "vitest";
import {
  agendaDocumentsOf,
  blockquoteDepth,
  collectAttachmentsFromBlockquote,
  findMinutesUrl,
  findParentRow,
  listAgendaDocuments,
} from "../../../../src/clients/granicus/dom-helpers.js";
import type {
  Element,
} from "domhandler";
import { loadHtml } from "../../../../src/clients/html-dom.js";

describe("blockquoteDepth", () => {
  it("counts every blockquote a node stands in, and no other ancestor", () => {
    const $ = loadHtml(
      '<div><p id="top">1.</p><blockquote><table><tbody><tr><td id="item">1.1</td></tr></tbody></table>' +
        '<blockquote><div><p id="sub">A</p></div></blockquote></blockquote><p id="after">2.</p></div>',
    );
    const depths = [$("#top"), $("#item"), $("#sub"), $("#after")].map((found) => found.toArray().map((node) => blockquoteDepth($, node)));
    expect(depths).toEqual([[0], [1], [2], [0]]);
  });
});

describe("collectAttachmentsFromBlockquote", () => {
  function loadNumberspace(html: string): {
    $: ReturnType<typeof loadHtml>;
    cell: Element;
  } {
    const $ = loadHtml(html);
    const cellEl = $("td.numberspace").get(0);
    if (cellEl === undefined) {
      throw new Error("test fixture missing td.numberspace");
    }
    return { $, cell: cellEl };
  }

  it("finds MetaViewer attachment links after the item table", () => {
    const html =
      "<table><tbody><tr>" +
      '<td class="numberspace">1.1</td>' +
      "<td>TITLE</td>" +
      "</tr></tbody></table>" +
      "<blockquote><div>" +
      '<a href="https://irvine.granicus.com/MetaViewer.php?meta_id=100">1.1</a>' +
      "</div></blockquote>";
    const { $, cell } = loadNumberspace(html);
    const result = collectAttachmentsFromBlockquote($, cell, "https://irvine.granicus.com");
    expect(result).toHaveLength(1);
    expect(result[0]?.attachmentType).toBe("staff_report");
  });

  it("walks over the text between the blocks and stops at the next item table", () => {
    const html =
      "<table><tbody><tr>" +
      '<td class="numberspace">1.1</td>' +
      "<td>TITLE</td>" +
      "</tr></tbody></table>\n" +
      "<blockquote><div>" +
      '<a href="https://x.com/MetaViewer.php?id=1">1.1</a>' +
      "</div></blockquote>\n" +
      "<table><tbody><tr>" +
      '<td class="numberspace">1.2</td>' +
      "<td>NEXT</td>" +
      "</tr></tbody></table>" +
      "<blockquote><div>" +
      '<a href="https://x.com/MetaViewer.php?id=2">1.2</a>' +
      "</div></blockquote>";
    const { $, cell } = loadNumberspace(html);
    const result = collectAttachmentsFromBlockquote($, cell, "https://irvine.granicus.com");
    expect(result).toHaveLength(1);
  });

  it("returns empty when there is no parent table", () => {
    const $ = loadHtml('<td class="numberspace">1.1</td>');
    const cellEl = $("td.numberspace").get(0);
    if (cellEl === undefined) throw new Error("missing fixture");
    const result = collectAttachmentsFromBlockquote($, cellEl, "https://irvine.granicus.com");
    expect(result).toHaveLength(0);
  });

  it("takes a hosted PDF and skips a link that is no document, as the page's list of documents does", () => {
    const html =
      "<table><tbody><tr>" +
      '<td class="numberspace">1.1</td>' +
      "<td>TITLE</td>" +
      "</tr></tbody></table>" +
      "<blockquote><div>" +
      '<a href="https://example.com/other.pdf">Other</a>' +
      '<a href="https://www.example.com/">City website</a>' +
      "</div></blockquote>";
    const { $, cell } = loadNumberspace(html);
    const result = collectAttachmentsFromBlockquote($, cell, "https://irvine.granicus.com");
    expect(result.map((attachment) => [attachment.url, attachment.title])).toEqual([
      ["https://example.com/other.pdf", "Other"],
    ]);
  });

  it("skips links without href", () => {
    const html =
      "<table><tbody><tr>" +
      '<td class="numberspace">1.1</td>' +
      "<td>TITLE</td>" +
      "</tr></tbody></table>" +
      "<blockquote><div>" +
      "<a>MetaViewer no href</a>" +
      '<a href="https://x.com/MetaViewer.php?id=1">1.1</a>' +
      "</div></blockquote>";
    const { $, cell } = loadNumberspace(html);
    const result = collectAttachmentsFromBlockquote($, cell, "https://irvine.granicus.com");
    expect(result).toHaveLength(1);
  });

  it("defaults empty link text to 'Staff Report'", () => {
    const html =
      "<table><tbody><tr>" +
      '<td class="numberspace">1.1</td>' +
      "<td>TITLE</td>" +
      "</tr></tbody></table>" +
      "<blockquote><div>" +
      '<a href="https://x.com/MetaViewer.php?id=1"></a>' +
      "</div></blockquote>";
    const { $, cell } = loadNumberspace(html);
    const result = collectAttachmentsFromBlockquote($, cell, "https://irvine.granicus.com");
    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe("Staff Report");
  });
});

describe("findParentRow", () => {
  it("finds the nearest <tr> ancestor", () => {
    const $ = loadHtml("<table><tr><td><a href='x'>link</a></td></tr></table>");
    const link = $("a").get(0);
    if (link === undefined) throw new Error("missing fixture");
    const row = findParentRow(link);
    expect(row?.name).toBe("tr");
  });

  it("returns null when there is no <tr> ancestor", () => {
    const $ = loadHtml("<div><a href='x'>link</a></div>");
    const link = $("a").get(0);
    if (link === undefined) throw new Error("missing fixture");
    expect(findParentRow(link)).toBe(null);
  });
});

describe("findMinutesUrl", () => {
  it("finds a MinutesViewer link on the row", () => {
    const $ = loadHtml(
      "<tr><td><a href='/MinutesViewer.php?id=1'>Minutes</a></td></tr>",
    );
    const row = $("tr").get(0);
    if (row === undefined) throw new Error("missing fixture");
    const result = findMinutesUrl($, row, "https://irvine.granicus.com");
    expect(result).toBe("https://irvine.granicus.com/MinutesViewer.php?id=1");
  });

  it("returns null when no MinutesViewer link exists", () => {
    const $ = loadHtml("<tr><td>No minutes here</td></tr>");
    const row = $("tr").get(0);
    if (row === undefined) throw new Error("missing fixture");
    expect(findMinutesUrl($, row, "https://irvine.granicus.com")).toBe(null);
  });

  it("returns null when row is null", () => {
    const $ = loadHtml("<tr></tr>");
    expect(findMinutesUrl($, null, "https://irvine.granicus.com")).toBe(null);
  });

  it("skips MinutesViewer links without href", () => {
    const $ = loadHtml(
      "<tr><td>" +
        "<a>MinutesViewer link no href</a>" +
        "<a href='/MinutesViewer.php?id=1'>Minutes</a>" +
        "</td></tr>",
    );
    const row = $("tr").get(0);
    if (row === undefined) throw new Error("missing fixture");
    const result = findMinutesUrl($, row, "https://irvine.granicus.com");
    expect(result).toBe("https://irvine.granicus.com/MinutesViewer.php?id=1");
  });

  it("ignores non-minutes MinutesViewer anchors (Spanish agenda, action, notices, summaries) and prefers Minutes", () => {
    const host = "https://example.granicus.com";
    const minutesOf = (cells: string): string | null => {
      const $ = loadHtml(`<tr>${cells}</tr>`);
      const row = $("tr").get(0);
      if (row === undefined) throw new Error("missing fixture");
      return findMinutesUrl($, row, host);
    };

    expect(minutesOf("<td><a href='/MinutesViewer.php?doc_id=es'>Agenda (Español)</a></td>")).toBe(null);

    expect(minutesOf(
      "<td><a href='/MinutesViewer.php?doc_id=es'>Agenda (Español)</a></td>" +
      "<td><a href='/MinutesViewer.php?doc_id=act'>Action</a></td>",
    )).toBe(null);

    expect(minutesOf(
      "<td><a href='/MinutesViewer.php?doc_id=es'>Agenda (Español)</a></td>" +
      "<td><a href='/MinutesViewer.php?doc_id=act'>Action</a></td>" +
      "<td><a href='/MinutesViewer.php?doc_id=min'>Minutes</a></td>",
    )).toBe(`${host}/MinutesViewer.php?doc_id=min`);

    for (const label of ["Agenda", "Cancellation Notice", "Adjournment Notice", "Summary", "Meeting Recap", "Audio Files", "Presentation"]) {
      expect(minutesOf(`<td><a href='/MinutesViewer.php?doc_id=bad'>${label}</a></td>`)).toBe(null);
    }

    expect(minutesOf(
      "<td><a href='/MinutesViewer.php?doc_id=gen'>Uploaded File</a></td>" +
      "<td><a href='/MinutesViewer.php?doc_id=cm'>City Minutes</a></td>",
    )).toBe(`${host}/MinutesViewer.php?doc_id=cm`);

    expect(minutesOf("<td><a href='/MinutesViewer.php?doc_id=gen'>Uploaded File</a></td>")).toBe(`${host}/MinutesViewer.php?doc_id=gen`);
    expect(minutesOf("<td><a href='/MinutesViewer.php?doc_id=dr'>Draft Minutes</a></td>")).toBe(`${host}/MinutesViewer.php?doc_id=dr`);
    expect(minutesOf(
      "<td><a href='/MinutesViewer.php?doc_id=gen'>Uploaded File</a></td>" +
      "<td><a href='/MinutesViewer.php?doc_id=ty'>Mintes</a></td>",
    )).toBe(`${host}/MinutesViewer.php?doc_id=ty`);
    expect(minutesOf("<td><a href='/MinutesViewer.php?doc_id=ico'><img src='/min.gif' alt='Minutes'/></a></td>")).toBe(`${host}/MinutesViewer.php?doc_id=ico`);
  });
});

describe("listAgendaDocuments", () => {
  const HOST = "https://tustin.granicus.com";

  it("names every document link once, in page order, and no page, address or meeting link", () => {
    const html = `
      <a href="MetaViewer.php?view_id=5&amp;event_id=1&amp;meta_id=10">Staff Report</a>
      <a href="mailto:clerk@tustinca.org">Clerk</a>
      <a href="https://d2kbkoa27fdvtw.cloudfront.net/placentia/abc0.html">Report</a>
      <a href="https://www.tustinca.org/">City website</a>
      <a href="https://us02web.zoom.us/j/1">Join</a>
      <a href="https://portal.laserfiche.com/Portal/DocView.aspx?id=1">Agenda in Spanish</a>
      <a href="https://example.org/files/Resolution.docx">Resolution</a>
      <a href="MetaViewer.php?view_id=5&amp;event_id=1&amp;meta_id=10">Staff Report again</a>
      <a href="/MetaViewer.php?view_id=5&amp;event_id=1&amp;meta_id=11">Attachment 1</a>`;

    const documents = listAgendaDocuments(loadHtml(html), HOST);

    expect(documents.map((document) => [document.title, document.url])).toEqual([
      ["Staff Report", "MetaViewer.php?view_id=5&event_id=1&meta_id=10"],
      ["Report", "https://d2kbkoa27fdvtw.cloudfront.net/placentia/abc0.html"],
      ["Resolution", "https://example.org/files/Resolution.docx"],
      ["Attachment 1", `${HOST}/MetaViewer.php?view_id=5&event_id=1&meta_id=11`],
    ]);
  });

  it("reads printed links by the same rule, with no title over a link named a staff report", () => {
    const documents = agendaDocumentsOf(
      [
        { href: "https://www.alisoviejoca.gov/", text: "www.alisoviejoca.gov" },
        { href: "https://legistarweb-production.s3.amazonaws.com/uploads/attachment/pdf/1/Staff_Report.pdf", text: "" },
      ],
      HOST,
    );

    expect(documents.map((document) => [document.title, document.url])).toEqual([
      ["Staff Report", "https://legistarweb-production.s3.amazonaws.com/uploads/attachment/pdf/1/Staff_Report.pdf"],
    ]);
  });
});
