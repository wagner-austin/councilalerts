import { describe, expect, it } from "vitest";

import { placeFromPacket } from "../../../src/clients/onbase/agenda-packet.js";
import { makeHeadersDownloadAccess, AttachmentKind } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import type { PdfOutlineEntry } from "@councilalerts/shared";

const ACCESS = makeHeadersDownloadAccess({ "User-Agent": "test-agent" });

function mark(title: string, pageNumber: number, children: readonly PdfOutlineEntry[] = []): PdfOutlineEntry {
  return { title, pageNumber, children };
}

function item(title: string): ParsedAgendaItem {
  return { number: "1", title, section: null, action: null, description: null, attachments: [] };
}

const ITEMS = [item("Proposed Oso Creek Parking Structure Cost Estimate and Potential Financing Options")];

describe("placeFromPacket", () => {
  it("lists nothing from a packet that bookmarks no page past its agenda", () => {
    const placed = placeFromPacket(ITEMS, new Set([0]), { url: "https://x/p.pdf", outline: [mark("Agenda", 1)], pageCount: 40 }, ACCESS);
    expect(placed).toEqual({ items: ITEMS, unplaced: null });
  });

  it("names a document the packet binds before every item's as one no item holds, and gives the item its report then its exhibits", () => {
    const placed = placeFromPacket(
      ITEMS,
      new Set([0]),
      {
        url: "https://x/p.pdf",
        outline: [
          mark("Agenda", 1),
          mark("Supplemental Correspondence", 6),
          mark("11. - Proposed Oso Creek Parking Structure Cost Estimate and Potential Financing Options", 9, [
            mark("Agenda Report - Oso Creek Parking Structure", 9),
            mark("Attachment 1 - Cost Estimate", 14),
          ]),
        ],
        pageCount: 20,
      },
      ACCESS,
    );
    expect(placed.items[0]?.attachments.map((a) => [a.title, a.attachmentType, a.pages, a.downloadAccess])).toEqual([
      ["Agenda Report - Oso Creek Parking Structure", AttachmentKind.StaffReport, { first: 9, last: 13 }, ACCESS],
      ["Attachment 1 - Cost Estimate", AttachmentKind.Other, { first: 14, last: 20 }, ACCESS],
    ]);
    expect(placed.unplaced).toEqual(["Supplemental Correspondence"]);
  });

  it("gives an item with a page nothing from the packet, which its page lists", () => {
    const placed = placeFromPacket(
      ITEMS,
      new Set(),
      {
        url: "https://x/p.pdf",
        outline: [mark("Agenda", 1), mark("11. - Proposed Oso Creek Parking Structure Cost Estimate and Potential Financing Options", 9)],
        pageCount: 20,
      },
      ACCESS,
    );
    expect(placed).toEqual({ items: ITEMS, unplaced: [] });
  });
});
