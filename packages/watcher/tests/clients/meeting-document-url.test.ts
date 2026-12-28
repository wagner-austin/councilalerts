import { describe, expect, it } from "vitest";

import {
  isMeetingDocumentName,
  isMeetingDocumentUrl,
} from "../../src/clients/meeting-document-url.js";

describe("isMeetingDocumentName", () => {
  it("tells Villa Park's documents from its photographs, bitmap and text file", () => {

    const names = [
      "Agenda 012726.pdf",
      "MINUTES 01052007.PDF",
      "Presentation.pptx",
      "20091106 Pics 001.jpg",
      "stage pic.bmp",
      "Signed letters for OCWD Prado and GWRS.txt",
    ];
    expect(names.filter(isMeetingDocumentName)).toEqual(["Agenda 012726.pdf", "MINUTES 01052007.PDF", "Presentation.pptx"]);
  });
});

describe("isMeetingDocumentUrl — document file extension branch", () => {
  it("returns true for .pdf with various terminators", () => {
    expect(isMeetingDocumentUrl("https://example.com/file.pdf")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/file.pdf?v=1")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/file.pdf#page=2")).toBe(true);
    expect(isMeetingDocumentUrl("https://ochft.org/s/OCHFT-Agenda.pdf")).toBe(true);
  });

  it("returns true for the canonical Office doc extensions", () => {

    expect(isMeetingDocumentUrl("https://example.com/x.doc")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/x.docx")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/x.xls")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/x.xlsx?v=1")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/x.ppt")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/x.pptx")).toBe(true);
  });

  it("is case-insensitive on extension", () => {
    expect(isMeetingDocumentUrl("https://example.com/FILE.PDF")).toBe(true);
    expect(isMeetingDocumentUrl("https://example.com/Report.DocX")).toBe(true);
  });

  it("returns false for non-document extensions", () => {
    expect(isMeetingDocumentUrl("https://example.com/file.html")).toBe(false);
    expect(isMeetingDocumentUrl("https://example.com/file.jpg")).toBe(false);
    expect(isMeetingDocumentUrl("https://example.com/file.txt")).toBe(false);
    expect(isMeetingDocumentUrl("https://example.com/file.mp4")).toBe(false);
  });

  it("returns false for substring-only matches (.pdfworld is not a pdf)", () => {

    expect(isMeetingDocumentUrl("https://example.com/file.pdfworld")).toBe(false);
    expect(isMeetingDocumentUrl("https://example.com/notes.pdf2")).toBe(false);
  });
});

describe("isMeetingDocumentUrl — Civica filebank extensionless handler branch", () => {
  it("matches the blobdload.asp handler with various BlobID forms", () => {

    expect(
      isMeetingDocumentUrl(
        "https://webadmin.cityofirvine.org/civica/filebank/blobdload.asp?BlobID=36812",
      ),
    ).toBe(true);
    expect(
      isMeetingDocumentUrl(
        "https://webadmin.cityofirvine.org/civica/filebank/blobdload.asp",
      ),
    ).toBe(true);
  });

  it("is case-insensitive on the handler path", () => {

    expect(
      isMeetingDocumentUrl(
        "https://webadmin.cityofirvine.org/CIVICA/FILEBANK/BLOBDLOAD.ASP?BlobID=1",
      ),
    ).toBe(true);
  });

  it("returns false for sibling /civica/ paths that are NOT the blobdload handler", () => {

    expect(
      isMeetingDocumentUrl(
        "https://webadmin.cityofirvine.org/civica/filebank/list",
      ),
    ).toBe(false);
    expect(
      isMeetingDocumentUrl(
        "https://webadmin.cityofirvine.org/civica/login",
      ),
    ).toBe(false);
  });
});

describe("isMeetingDocumentUrl — the 2026-06-29 squarespace incident", () => {
  it("returns false for the OCHFT page-nav URLs that polluted the extract_jobs queue", () => {

    const badUrls: readonly string[] = [
      "https://ochft.org/news",
      "https://ochft.org/developments",
      "https://ochft.org/affordable-adu-loan-program",
      "https://ochft.org/affordable-housing-amenity-explorer",
      "https://ochft.org/identifying-sites-for-affordable-housing",
      "https://ochft.org/board-meeting-calendar",
      "https://ochft.org/current-past-board-agenda-minutes",
      "https://ochft.org/financial-statements-annual-reports",
      "https://ochft.org/jpa-bylaws",
      "https://ochft.org/oc-housing-funding-strategy",
      "https://ochft.org/presentations",
      "https://ochft.org/history",
      "https://ochft.org/board-of-directors",
      "https://ochft.org/2024-board-agenda-minutes",
      "https://ochft.org/2023-board-agenda-minutes",
    ];
    for (const url of badUrls) {
      expect(isMeetingDocumentUrl(url)).toBe(false);
    }
  });

  it("returns true for the OCHFT URLs that ARE legitimate meeting packet PDFs", () => {

    const goodUrls: readonly string[] = [
      "https://ochft.org/s/OCHFT-1-15-25-Agenda-Packet-Updated.pdf",
      "https://ochft.org/s/1-15-2025-OCHFT-SAM.pdf",
      "https://ochft.org/s/OCHFT-3-18-26-Agenda-Packet.pdf",
    ];
    for (const url of goodUrls) {
      expect(isMeetingDocumentUrl(url)).toBe(true);
    }
  });
});
