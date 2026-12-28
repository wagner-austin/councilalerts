import { describe, expect, it } from "vitest";

import type { PacketCover } from "../../../src/parsers/agenda-pdf/packet-covers.js";
import { packetOutlineItemDocuments } from "../../../src/parsers/agenda-pdf/packet-outline.js";
import { item, mark, rows } from "./_outline.js";

function cover(number: string, pageNumber: number, refersTo: string | null = null): PacketCover {
  return { number, pageNumber, title: `ITEM ${number}`, refersTo };
}

describe("packetOutlineItemDocuments: item covers", () => {
  it("ends a document at the next item's cover", () => {

    const { documents } = packetOutlineItemDocuments(
      [mark("6.8 - Catch Basin Maintenance Services Agreement", 139), mark("7.1 - 3 - Proposed Fee Schedule", 173)],
      207,
      10,
      [item("6.8", "Catch Basin Maintenance Services"), item("7.1", "Cannabis Storefront Retailer Fees")],
      [cover("6.8", 137), cover("6.9", 161), cover("7.1", 163), cover("7.2", 183)],
    );
    expect([rows(documents, 0), rows(documents, 1)]).toEqual([
      { reports: [["6.8 - Catch Basin Maintenance Services Agreement", 139, 160]], exhibits: [] },
      { reports: [["7.1 - 3 - Proposed Fee Schedule", 173, 182]], exhibits: [] },
    ]);
  });

  it("names no bookmark that opens on a cover as a document no item holds", () => {
    const { unplaced } = packetOutlineItemDocuments(
      [mark("Agenda Numbers 09-20-23", 11), mark("4.1 - Proclamation Hunger Action Month", 13), mark("Written Comments", 19)],
      40,
      10,
      [item("4.1", "Hunger Action Month")],
      [cover("4.1", 11), cover("4.2", 15)],
    );
    expect(unplaced).toEqual(["Written Comments"]);
  });

  it("gives each item whose cover sends the reader to another number that number's documents as its first reports", () => {
    const { documents, unplaced } = packetOutlineItemDocuments(
      [
        mark("6.0 - AR Consent Calendar Summary 09-20-23", 23),
        mark("6.0 - 2 - Intentionally Blank", 27),
        mark("6.1 - 08-16-23 LW Minutes", 29),
        mark("7.1 - 1 - AR Cannabis Storefront Retailer Fees", 165),
      ],
      207,
      10,
      [
        item("6.1", "City Council Minutes"),
        item("6.9", "Water Quality Treatment Project"),
        item("7.1", "Cannabis Storefront Retailer Fees"),
      ],
      [cover("6.0", 21), cover("6.1", 27, "6.0"), cover("6.9", 161, "6.0"), cover("7.1", 163)],
    );
    expect([rows(documents, 0), rows(documents, 1), rows(documents, 2)]).toEqual([
      {
        reports: [
          ["6.0 - AR Consent Calendar Summary 09-20-23", 23, 26],
          ["6.1 - 08-16-23 LW Minutes", 29, 160],
        ],
        exhibits: [],
      },

      { reports: [["6.0 - AR Consent Calendar Summary 09-20-23", 23, 26]], exhibits: [] },
      { reports: [["7.1 - 1 - AR Cannabis Storefront Retailer Fees", 165, 207]], exhibits: [] },
    ]);
    expect(unplaced).toEqual([]);
  });

  it("sends the reader to no item's own bookmark", () => {

    const { documents } = packetOutlineItemDocuments(
      [mark("6.0 - AR Consent Calendar Summary", 23), mark("6.1 - LW Minutes", 29)],
      40,
      10,
      [item("6.0", "Consent Calendar Summary"), item("6.1", "City Council Minutes")],
      [cover("6.0", 21), cover("6.1", 27, "6.0")],
    );
    expect(rows(documents, 1)).toEqual({ reports: [["6.1 - LW Minutes", 29, 40]], exhibits: [] });
  });
});
