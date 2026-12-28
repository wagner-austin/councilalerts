import { loadHtml } from "../../../src/clients/html-dom.js";
import { describe, expect, it } from "vitest";

import {
  cellTitleAfter,
  isSectionRow,
  LETTERED_ITEM_NUMBER,
  SUB_ITEM_NUMBER,
  subItemSection,
} from "../../../src/clients/granicus/agenda-sub-items.js";

const PAGE = loadHtml(
  [
    `<table><tbody><tr><td class="numberspace"><strong>D.</strong></td><td><strong>PUBLIC HEARINGS:</strong></td></tr></tbody></table>`,
    `<blockquote><table><tbody><tr><td class="numberspace">1.</td><td>Introduction and First Reading</td></tr></tbody></table>`,
    `<table><tbody><tr><td class="numberspace">A.</td></tr></tbody></table></blockquote>`,
  ].join(""),
);
const [SECTION_CELL, ITEM_CELL, BARE_CELL] = PAGE("td.numberspace").toArray();

describe("the numbers under a numbered item", () => {
  it("reads 1.a. and 2.1 as extending a number, a. as lettered on its own, and an action's 1) as neither", () => {
    expect(["1.a.", "2.1", "2.1.", "a.", "1)", "4"].map((text) => [SUB_ITEM_NUMBER.test(text), LETTERED_ITEM_NUMBER.test(text)])).toEqual([
      [true, false],
      [true, false],
      [true, false],
      [false, true],
      [false, false],
      [false, false],
    ]);
  });
});

describe("subItemSection", () => {
  it("takes the heading before a parenthesis or colon, or the whole title", () => {
    expect(["CONSENT CALENDAR (Items 1.a. through 1.j.): All items", "PUBLIC HEARINGS:", "STUDY SESSION"].map(subItemSection)).toEqual([
      "CONSENT CALENDAR",
      "PUBLIC HEARINGS",
      "STUDY SESSION",
    ]);
  });
});

describe("isSectionRow and cellTitleAfter", () => {
  it("reads a lettered row shallower than the items as a section, with its title", () => {
    if (SECTION_CELL === undefined || ITEM_CELL === undefined || BARE_CELL === undefined) {
      throw new Error("the page has three number cells");
    }
    expect([isSectionRow(PAGE, SECTION_CELL, 1), isSectionRow(PAGE, ITEM_CELL, 1), isSectionRow(PAGE, BARE_CELL, 1)]).toEqual([true, false, false]);
    expect([cellTitleAfter(PAGE, SECTION_CELL), cellTitleAfter(PAGE, BARE_CELL)]).toEqual(["PUBLIC HEARINGS:", ""]);
  });
});
