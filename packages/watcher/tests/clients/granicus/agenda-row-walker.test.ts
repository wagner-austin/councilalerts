import { TITLE_MAX_LENGTH } from "../../../src/clients/printed-text.js";
import { describe, expect, it } from "vitest";

import { extractItemsFromHtml } from "../../../src/clients/granicus/agenda-walker.js";

const BASE_URL = "https://tustin.granicus.com";

function row(number: string, text: string): string {
  return `<div><table><tbody><tr><td width=40><p>${number}</p></td><td><p>${text}</p></td></tr></tbody></table></div>`;
}

function report(metaId: string): string {
  return `<div><a href="/MetaViewer.php?view_id=5&clip_id=1&meta_id=${metaId}" class="Document Document2">AGENDA REPORT</a></div>`;
}

function page(...parts: readonly string[]): string {
  return `<html><body>${parts.join("")}</body></html>`;
}

describe("row-format walker edge shapes", () => {
  it("sections an item with no heading above it as null and absolutises a root-relative report", () => {
    const items = extractItemsFromHtml(page(row("1.", "ONLY ITEM"), report("10")), BASE_URL);
    expect(items).toEqual([
      {
        number: "1",
        title: "ONLY ITEM",
        section: null,
        action: null,
        description: null,
        attachments: [
          {
            url: `${BASE_URL}/MetaViewer.php?view_id=5&clip_id=1&meta_id=10`,
            title: "AGENDA REPORT",
            attachmentType: "staff_report",
            content: null,
            vaultDocId: null,
            pages: null,
            downloadAccess: { kind: "open" },
          },
        ],
      },
    ]);
  });

  it("gives a heading row with no text no section name", () => {
    const items = extractItemsFromHtml(page(row("", "CONSENT"), row("", ""), row("1.", "ITEM")), BASE_URL);
    expect(items.map((item) => [item.number, item.section])).toEqual([["1", null]]);
  });

  it("skips a number cell with no text cell beside it", () => {
    const items = extractItemsFromHtml(
      page(
        `<div><table><tbody><tr><td width=40><p>1.</p></td></tr></tbody></table></div>`,
        row("2.", "SECOND"),
      ),
      BASE_URL,
    );
    expect(items.map((item) => item.number)).toEqual(["2"]);
  });

  it("does not make an item of a numbered row with no text, and its reports stay with the item above", () => {
    const items = extractItemsFromHtml(page(row("1.", "FIRST"), row("2.", ""), report("11")), BASE_URL);
    expect(items.map((item) => [item.number, item.attachments.length])).toEqual([["1", 1]]);
  });

  it("keeps a numbered line nested under an item inside that item", () => {
    const items = extractItemsFromHtml(
      page(
        row("", "CLOSED SESSION ITEMS - explanation"),
        `<blockquote>${row("1.", "CLAIMS")}<blockquote>${row("1.", "Claim of A")}${report("12")}</blockquote></blockquote>`,
      ),
      BASE_URL,
    );
    expect(items.map((item) => [item.number, item.section, item.attachments.length])).toEqual([
      ["1", "CLOSED SESSION ITEMS", 1],
    ]);
  });

  it("ignores a strong inside a row and ends an item's reports at a strong outside one", () => {
    const items = extractItemsFromHtml(
      page(
        `<strong>REGULAR MEETING</strong>`,
        row("1.", "<strong>BOLD</strong> ITEM"),
        report("13"),
        `<strong></strong>`,
        report("14"),
      ),
      BASE_URL,
    );
    expect(items.map((item) => [item.number, item.section, item.attachments.map((a) => a.url.slice(-2))])).toEqual([
      ["1", "REGULAR MEETING", ["13"]],
      ["REGULAR MEETING", "REGULAR MEETING", ["14"]],
    ]);
  });

  it("caps a title and a heading at the title limit", () => {
    const long = "X".repeat(TITLE_MAX_LENGTH + 5);
    const items = extractItemsFromHtml(page(row("", long), row("1.", long)), BASE_URL);
    expect(items.map((item) => [item.title.length, item.section?.length])).toEqual([
      [TITLE_MAX_LENGTH, TITLE_MAX_LENGTH],
    ]);
  });
});
