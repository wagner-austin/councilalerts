import { describe, expect, it } from "vitest";

import { OPEN_DOWNLOAD_ACCESS, AttachmentKind } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { unplacedDocuments } from "../../src/parsers/unplaced-documents.js";

function document(url: string, title: string): ParsedAttachment {
  return {
    url,
    title,
    attachmentType: AttachmentKind.StaffReport,
    content: null,
    vaultDocId: null,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
}

function item(number: string, attachments: readonly ParsedAttachment[]): ParsedAgendaItem {
  return { number, title: `Item ${number}`, section: null, action: null, description: null, attachments };
}

const REPORT = document("https://city.example/f/1", "Staff Report");
const EXHIBIT = document("https://city.example/f/2", "Exhibit A");
const MEMO = document("https://city.example/f/3", "Consent Calendar Summary");
const LETTER = document("https://city.example/f/4", "Public Comment Letters");

describe("unplacedDocuments", () => {
  it("names the listed documents no item holds, in the list's order", () => {
    const items = [item("1.", [REPORT]), item("2.", [EXHIBIT])];
    expect(unplacedDocuments(items, [LETTER, REPORT, MEMO, EXHIBIT])).toEqual([
      "Public Comment Letters",
      "Consent Calendar Summary",
    ]);
  });

  it("is empty when every listed document is held, and when nothing is listed", () => {
    const items = [item("1.", [REPORT, EXHIBIT]), item("2.", [])];
    expect(unplacedDocuments(items, [EXHIBIT, REPORT])).toEqual([]);
    expect(unplacedDocuments(items, [])).toEqual([]);
  });

  it("matches by URL, so a held document under another title is still held", () => {
    const retitled = document(REPORT.url, "Agenda Report");
    expect(unplacedDocuments([item("1.", [REPORT])], [retitled])).toEqual([]);
  });

  it("returns a frozen list", () => {
    expect(Object.isFrozen(unplacedDocuments([], [MEMO]))).toBe(true);
  });
});
