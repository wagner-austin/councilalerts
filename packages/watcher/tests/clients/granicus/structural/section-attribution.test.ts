import {
  describe,
  expect,
  it,
} from "vitest";

import { extractItemsFromHtml } from "../../../../src/clients/granicus/agenda-walker.js";

describe("section attribution", () => {
  it("honours a heading that no keyword allowlist would have matched (COUNCIL BUSINESS)", () => {
    const html = `
      <div><strong>CONSENT CALENDAR (ESTIMATED START: 6:45 P.M.)</strong></div>
      <table><tr><td class="numberspace">3.8</td><td>COMMUNITY PARTNERSHIP FUND GRANT NOMINATIONS</td></tr></table>
      <div><strong>COUNCIL BUSINESS</strong></div>
      <table><tr><td class="numberspace">4.1</td><td>AGREEMENT FOR EMPLOYMENT OF SEAN JOYCE AS CITY MANAGER</td></tr></table>
      <table><tr><td class="numberspace">4.6</td><td>CONSIDERATION OF A REQUEST BY COUNCILMEMBER LIU TO DISCUSS THE PREPARATION OF A KRATOM ORDINANCE</td></tr></table>
    `;
    const items = extractItemsFromHtml(html, "https://irvine.granicus.com/");
    expect(items.map((i) => [i.number, i.section])).toEqual([
      ["3.8", "CONSENT CALENDAR (ESTIMATED START: 6:45 P.M.)"],
      ["4.1", "COUNCIL BUSINESS"],
      ["4.6", "COUNCIL BUSINESS"],
    ]);
  });

  it("ignores an item-internal ACTION: label — a <strong> inside a <td> is never a heading", () => {
    const html = `
      <div><strong>PUBLIC HEARINGS</strong></div>
      <table><tr><td class="numberspace">5.1</td><td>ZONE CHANGE<strong>ACTION:</strong> Adopt</td></tr></table>
    `;
    const items = extractItemsFromHtml(html, "https://irvine.granicus.com/");
    expect(items.map((i) => [i.number, i.section])).toEqual([
      ["5.1", "PUBLIC HEARINGS"],
    ]);
  });

  it("does not let a bold tag between two items of the same section rename that section", () => {

    const html = `
      <div><strong>PUBLIC HEARINGS</strong></div>
      <table><tr><td class="numberspace">5.1</td><td>FIRST ITEM</td></tr></table>
      <div><strong>2) Close the public hearing.</strong></div>
      <table><tr><td class="numberspace">5.2</td><td>SECOND ITEM</td></tr></table>
    `;
    const items = extractItemsFromHtml(html, "https://irvine.granicus.com/");
    expect(items.map((i) => [i.number, i.section])).toEqual([
      ["5.1", "PUBLIC HEARINGS"],
      ["5.2", "PUBLIC HEARINGS"],
    ]);
  });

  it("emits no section for items published before any heading", () => {
    const html = `
      <table><tr><td class="numberspace">1.1</td><td>ROLL CALL ITEM</td></tr></table>
    `;
    const items = extractItemsFromHtml(html, "https://irvine.granicus.com/");
    expect(items.map((i) => [i.number, i.section])).toEqual([["1.1", null]]);
  });
});
