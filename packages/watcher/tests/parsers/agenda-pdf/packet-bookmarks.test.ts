import { describe, expect, it } from "vitest";

import {
  ATTACHMENT_LABEL,
  isNestedLetteredAttachment,
  keysItems,
  LETTERED_ATTACHMENT,
  wrapsItems,
} from "../../../src/parsers/agenda-pdf/packet-bookmarks.js";
import type { PlacedNode } from "../../../src/parsers/agenda-pdf/packet-shape.js";

function node(index: number, title: string, pageNumber: number, depth: number, children: readonly number[] = []): PlacedNode {
  return { index, title, pageNumber, depth, children: [...children] };
}

describe("the attachment patterns", () => {
  it("reads a lower-case lettered attachment and an attachment's label, and no title's first word", () => {
    expect(["a. ATTACHMENT A-1 Spending Plan", "A Resolution adopting the FY 2023-24 Budget"].map((t) => LETTERED_ATTACHMENT.test(t))).toEqual([
      true,
      false,
    ]);
    expect(["Attachment: A", "Exhibit A - Attachment 1 - SMP Guidelines", "Staff Report"].map((t) => ATTACHMENT_LABEL.test(t))).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe("isNestedLetteredAttachment", () => {
  it("reads a lettered bookmark under another as its attachment, and one at the top as an item's own", () => {
    expect([
      isNestedLetteredAttachment(node(3, "a. 200114 CC Minutes", 11, 3)),
      isNestedLetteredAttachment(node(0, "a. Approval of Minutes", 4, 0)),
      isNestedLetteredAttachment(node(3, "Printout: 2046 : Approval of Minutes", 10, 3)),
    ]).toEqual([true, false, false]);
  });
});

describe("keysItems", () => {
  it("knows a packet that prints CivicClerk's item keys anywhere in a title, and one of plain titles", () => {
    expect(keysItems([node(0, "Appendix", 4, 0), node(1, "3.2 · 2046 : Approval of Minutes", 4, 1)])).toBe(true);
    expect(keysItems([node(0, "Printout: 2237 : Continuing Local Emergency", 4, 0)])).toBe(true);

    expect(
      keysItems([
        node(0, "Fiscal Year 2018/19 Audit Reports", 6, 0),
        node(1, "Resolution No. 2020 : 15", 9, 0),
        node(2, "2020: Budget Workshop", 11, 0),
      ]),
    ).toBe(false);
  });
});

describe("wrapsItems", () => {
  it("reads a bookmark opening on its first child's page whose children each name an item as a wrapper", () => {
    const appendix = [
      node(0, "Appendix", 4, 0, [1, 2]),
      node(1, "2237 : Continuing Local Emergency", 4, 1),
      node(2, "3.2 · 2046 : Approval of Minutes", 9, 1),
    ];
    expect(wrapsItems(appendix, requireNode(appendix, 0))).toBe(true);
  });

  it("reads a bookmark calling itself the agenda packet, opening on its first child's page, as a wrapper whatever its children are titled", () => {

    const packet = [
      node(0, "4-20-2021 - Agenda Packet", 6, 0, [1, 2]),
      node(1, "Receive and File the Draft Minutes of April 6, 2021 Regular City Council Meeting", 6, 1),
      node(2, "Hydrogeological/Well Rehabilitation Consultant Services", 25, 1),
    ];
    const later = [node(0, "4-20-2021 - Agenda Packet", 5, 0, [1]), node(1, "CDBG Action Plan Amendments", 6, 1)];
    expect([wrapsItems(packet, requireNode(packet, 0)), wrapsItems(later, requireNode(later, 0))]).toEqual([true, false]);
  });

  it("reads an item's bookmark opening on its staff report, a bookmark on a later page, and a leaf as no wrapper", () => {
    const item = [node(0, "4.2 Minutes", 41, 0, [1]), node(1, "Staff Report", 41, 1)];
    const later = [node(0, "Appendix", 3, 0, [1]), node(1, "2237 : Continuing Local Emergency", 4, 1)];
    expect([
      wrapsItems(item, requireNode(item, 0)),
      wrapsItems(later, requireNode(later, 0)),
      wrapsItems(later, requireNode(later, 1)),
    ]).toEqual([false, false, false]);
  });
});

function requireNode(nodes: readonly PlacedNode[], index: number): PlacedNode {
  const found = nodes[index];
  if (found === undefined) {
    throw new Error(`no bookmark ${String(index)}`);
  }
  return found;
}
