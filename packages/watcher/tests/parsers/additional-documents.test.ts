import { describe, expect, it } from "vitest";

import { additionalDocumentsItems } from "../../src/parsers/additional-documents.js";
import {
  ADDITIONAL_DOCUMENTS_ITEM_TITLE,
  OPEN_DOWNLOAD_ACCESS,
  AttachmentKind,
} from "@councilalerts/civic-sources";
import type { ParsedAttachment } from "@councilalerts/civic-sources";

const FLYER: ParsedAttachment = {
  url: "https://city.example/f/9",
  title: "Candidates Forum 2026",
  attachmentType: AttachmentKind.Image,
  content: null,
  vaultDocId: null,
  pages: null,
  downloadAccess: OPEN_DOWNLOAD_ACCESS,
};

describe("additionalDocumentsItems", () => {
  it("puts the files on one unnumbered item titled Additional Documents", () => {
    expect(ADDITIONAL_DOCUMENTS_ITEM_TITLE).toBe("Additional Documents");
    expect(additionalDocumentsItems([FLYER])).toEqual([
      {
        number: "",
        title: "Additional Documents",
        section: null,
        action: null,
        description: null,
        attachments: [FLYER],
      },
    ]);
  });

  it("makes no item when there is no file", () => {
    expect(additionalDocumentsItems([])).toEqual([]);
  });

  it("returns a frozen list either way", () => {
    expect(Object.isFrozen(additionalDocumentsItems([]))).toBe(true);
    expect(Object.isFrozen(additionalDocumentsItems([FLYER]))).toBe(true);
  });
});
