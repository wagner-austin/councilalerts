import { TITLE_MAX_LENGTH } from "../../../src/clients/printed-text.js";
import { describe, expect, it } from "vitest";

import { extractItemsFromHtml } from "../../../src/clients/granicus/agenda-walker.js";

const BASE_URL = "https://irvine.granicus.com";

function pageWithLeadingAttachment(heading: string | null): string {
  const headingHtml = heading === null ? "" : `<strong>${heading}</strong>`;
  return `<html><body>
    ${headingHtml}
    <blockquote><div><a href="${BASE_URL}/MetaViewer.php?view_id=68&event_id=1&meta_id=9001">Orphan Packet</a></div></blockquote>
    <table><tr><td class="numberspace">1.1</td><td>A Numbered Item</td></tr></table>
  </body></html>`;
}

describe("attachments appearing before any section heading", () => {
  it("emits them under an explicitly unsectioned item rather than dropping them", () => {
    const items = extractItemsFromHtml(pageWithLeadingAttachment(null), BASE_URL);

    expect(items.map((i) => [i.number, i.title])).toEqual([
      ["1.1", "A Numbered Item"],
      ["Attachments without a section heading",
        "Attachments without a section heading"],
    ]);

    const synthetic = items[1];
    if (synthetic === undefined) {
      throw new Error("expected a section-level item at index 1");
    }
    expect(synthetic.section).toBeNull();
    expect(synthetic.attachments.map((a) => [a.title, a.url])).toEqual([
      [
        "Orphan Packet",
        `${BASE_URL}/MetaViewer.php?view_id=68&event_id=1&meta_id=9001`,
      ],
    ]);
  });
});

describe("section heading longer than the title cap", () => {
  it("truncates the synthetic item title to TITLE_MAX_LENGTH but keeps section verbatim", () => {
    const longHeading = "H".repeat(TITLE_MAX_LENGTH + 120);
    const items = extractItemsFromHtml(
      pageWithLeadingAttachment(longHeading),
      BASE_URL,
    );

    const synthetic = items[1];
    if (synthetic === undefined) {
      throw new Error("expected a section-level item at index 1");
    }
    expect(synthetic.number).toEqual("H".repeat(TITLE_MAX_LENGTH));
    expect(synthetic.title).toEqual("H".repeat(TITLE_MAX_LENGTH));

    expect(synthetic.section).toEqual(longHeading);
  });
});
