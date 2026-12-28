import { describe, expect, it } from "vitest";

import {
  DOCUMENT_HOLDER_ITEM_TITLES,
  meetingDocumentsItem,
  otherDocumentsItems,
} from "../../src/parsers/document-holders.js";
import { OPEN_DOWNLOAD_ACCESS } from "../../src/parsers/download-access.js";
import { AttachmentKind } from "../../src/parsers/meeting-types/attachment-kind.js";
import type { ParsedAttachment } from "../../src/parsers/meeting-types/attachment.js";

const AGENDA: ParsedAttachment = {
  url: "https://city.example/agenda/2026-10-14.pdf",
  title: "Agenda",
  attachmentType: AttachmentKind.Document,
  content: null,
  vaultDocId: null,
  pages: null,
  downloadAccess: OPEN_DOWNLOAD_ACCESS,
};

describe("DOCUMENT_HOLDER_ITEM_TITLES", () => {
  it("lists the five titles a document-holding item is built under", () => {
    expect(DOCUMENT_HOLDER_ITEM_TITLES).toEqual([
      "Other Documents",
      "Additional Documents",
      "Meeting Documents",
      "Attachments without a section heading",
      "Agenda Packet",
    ]);
  });
});

describe("otherDocumentsItems", () => {
  it("holds the documents on one item numbered and titled Other Documents, and makes none for no document", () => {
    expect([otherDocumentsItems([AGENDA]), otherDocumentsItems([])]).toEqual([
      [{ number: "Other Documents", title: "Other Documents", section: null, action: null, description: null, attachments: [AGENDA] }],
      [],
    ]);
  });
});

describe("meetingDocumentsItem", () => {
  it("holds the documents on one item numbered 1 and titled Meeting Documents", () => {
    expect(meetingDocumentsItem([AGENDA])).toEqual({
      number: "1",
      title: "Meeting Documents",
      section: null,
      action: null,
      description: null,
      attachments: [AGENDA],
    });
  });
});
