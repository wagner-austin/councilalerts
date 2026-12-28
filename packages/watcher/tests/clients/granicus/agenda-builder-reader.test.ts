import { TITLE_MAX_LENGTH } from "../../../src/clients/printed-text.js";
import { describe, expect, it } from "vitest";

import { extractItemsFromHtml } from "../../../src/clients/granicus/agenda-walker.js";

const BASE_URL = "https://placentia.granicus.com";

function page(...parts: readonly string[]): string {
  return `<html><body><p class="p-from-rte">header</p>${parts.join("")}</body></html>`;
}

describe("agenda-builder reader edge shapes", () => {
  it("skips an item heading that prints nothing and sections nothing under an empty heading", () => {
    const items = extractItemsFromHtml(
      page("<h2></h2>", "<h3> </h3>", `<h3><p class="p-from-rte">LONE ITEM</p></h3>`),
      BASE_URL,
    );
    expect(items).toEqual([
      {
        number: "",
        title: "LONE ITEM",
        section: null,
        action: null,
        description: null,
        attachments: [],
      },
    ]);
  });

  it("caps a title and a heading at the title limit", () => {
    const long = "X".repeat(TITLE_MAX_LENGTH + 5);
    const items = extractItemsFromHtml(
      page(`<h2>${long}</h2>`, `<h3><span>1.a</span> <span><p class="p-from-rte">${long}</p></span></h3>`),
      BASE_URL,
    );
    expect(items.map((item) => [item.number, item.title.length, item.section?.length])).toEqual([
      ["1.a", TITLE_MAX_LENGTH, TITLE_MAX_LENGTH],
    ]);
  });

  it("reads a typed number and ignores a link that is not http", () => {
    const items = extractItemsFromHtml(
      page(`<h3><a href="mailto:clerk@example.org"><p class="p-from-rte">B. SECOND ITEM</p></a></h3>`),
      BASE_URL,
    );
    expect(items.map((item) => [item.number, item.title, item.attachments.length])).toEqual([["B", "SECOND ITEM", 0]]);
  });
});
