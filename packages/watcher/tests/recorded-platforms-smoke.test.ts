import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  AttachmentKind,
  OPEN_DOWNLOAD_ACCESS,
  type ParsedAttachment,
} from "@councilalerts/civic-sources";
import { OnBaseDocumentType } from "../src/clients/onbase/download.js";
import { agendaLinkChunkPaths } from "../src/clients/agendalink/token.js";
import {
  decodeCivicClerkEventMedia,
  decodeCivicClerkMeetingItems,
} from "../src/clients/civicclerk/decode.js";
import { parseAgendaCenterOutline } from "../src/clients/civicplus-agendacenter/outline.js";
import { parseDestinyAgenda } from "../src/clients/destiny/agenda.js";
import { parseDnnModulePage } from "../src/clients/dnn-digital-assets/page.js";
import { readIsiPlayerFile } from "../src/clients/escribe/media-player.js";
import {
  decodeLegistarEventItem,
  decodeLegistarMatterText,
} from "../src/clients/legistar/decode.js";
import { parseOnBaseItemDetailHtml } from "../src/clients/onbase/agenda-item.js";
import { itemizeAgendaPdf } from "../src/parsers/agenda-pdf/agenda.js";
import { readWordDocument } from "../src/parsers/word-agenda/document.js";
import { itemizeWordAgenda } from "../src/parsers/word-agenda/itemize.js";

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));

function readText(rel: string): string {
  return readFileSync(resolve(TESTS_DIR, rel), "utf8");
}

function readBytes(rel: string): Uint8Array {
  return new Uint8Array(readFileSync(resolve(TESTS_DIR, rel)));
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildSyntheticZip(entries: readonly { readonly name: string; readonly content: string }[]): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawBuf = Buffer.from(entry.content, "utf8");
    const compBuf = deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, compBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + compBuf.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return new Uint8Array(Buffer.concat([...localParts, centralBuf, eocd]));
}

function buildSyntheticPdf(pages: readonly (readonly string[])[]): Uint8Array {
  const objects: string[] = [];
  const pageIds: number[] = [];
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push("");
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");
  let nextId = 4;
  for (const lines of pages) {
    const contentId = nextId++;
    const pageId = nextId++;
    pageIds.push(pageId);
    const ops: string[] = ["BT", "/F1 12 Tf"];
    let y = 740;
    for (const line of lines) {
      const escaped = line.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
      ops.push(`1 0 0 1 72 ${String(y)} Tm (${escaped}) Tj`);
      y -= 18;
    }
    ops.push("ET");
    const stream = ops.join("\n");
    objects.push(`${String(contentId)} 0 obj\n<< /Length ${String(Buffer.byteLength(stream, "utf8"))} >>\nstream\n${stream}\nendstream\nendobj\n`);
    objects.push(`${String(pageId)} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${String(contentId)} 0 R >>\nendobj\n`);
  }
  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${String(id)} 0 R`).join(" ")}] /Count ${String(pageIds.length)} >>\nendobj\n`;
  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefPos = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${String(offsets.length)}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${String(offsets.length)} /Root 1 0 R >>\nstartxref\n${String(xrefPos)}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, "utf8"));
}

describe("audited platform recordings and synthetic documents", () => {
  it("AgendaLink: extracts static chunk paths from Brea engage page HTML", () => {
    const html = readText("clients/agendalink/fixtures/breaca-page.captured.html");
    const paths = agendaLinkChunkPaths(html);
    expect(paths.length).toBeGreaterThan(5);
    expect(paths.some((p) => p.includes("/_next/static/chunks/3812-"))).toBe(true);
  });

  it("CivicClerk: decodes La Palma agenda items and Los Alamitos event media", () => {
    const items = decodeCivicClerkMeetingItems(
      JSON.parse(readText("clients/civicclerk/fixtures/la-palma-2025-02-03-meeting-460.captured.json")),
    );
    expect(items.length).toBeGreaterThanOrEqual(5);
    const media = decodeCivicClerkEventMedia(
      JSON.parse(readText("clients/civicclerk/fixtures/los-alamitos-2022-05-16-event-media-1247.captured.json")),
    );
    expect(media).toBeNull();
  });

  it("CivicPlus AgendaCenter: parses San Clemente outline HTML", () => {
    const outline = parseAgendaCenterOutline(
      readText("clients/civicplus-agendacenter/fixtures/san-clemente/outline-_09052023-149.captured.html"),
      "https://www.san-clemente.org/AgendaCenter/ViewFile/Agenda/_09052023-149",
    );
    expect(outline.length).toBe(2);
  });

  it("Destiny: parses La Habra notice of adjournment HTML", () => {
    const agenda = parseDestinyAgenda(readText("clients/destiny/fixtures/la-habra-agenda-72.captured.html"));
    expect(agenda.notice).not.toBeNull();
  });

  it("DNN Digital Assets: extracts verification token, module, tab, and root folder from Villa Park archive HTML", () => {
    const page = parseDnnModulePage(
      readText("clients/dnn-digital-assets/fixtures/villa-park-archive-2007.captured.html"),
      "__RequestVerificationToken=synthetic",
      "https://villapark.org/Council-and-Committees/Council-Agenda-and-Minutes/Archives/2007",
    );
    expect(page.moduleId).toBe("749");
    expect(page.tabId).toBe("289");
    expect(page.rootFolderId).toBe(411);
  });

  it("eScribe: extracts video client ID and filename from Yorba Linda player HTML", () => {
    const parsed = readIsiPlayerFile(readText("clients/escribe/fixtures/yorba-linda-player-2026-11-17.captured.html"));
    expect(parsed).toEqual({
      kind: "file",
      clientId: "yorbalinda",
      fileName: "Primary Encoder_CC_2026-11-17-09-26.mp4",
    });
  });

  it("Granicus / OnBase: parses Mission Viejo item detail HTML and Irvine OnBase meeting search rows", () => {
    const parsed = parseOnBaseItemDetailHtml(
      readText("clients/granicus/fixtures/onbase-hosted-mission-viejo-2288-item-22032.html"),
      "https://example.com",
      "mv",
      22032,
      OnBaseDocumentType.Agenda,
    );
    expect(parsed.kind).toBe("detail");
    if (parsed.kind === "detail") {
      expect(parsed.detail.title).toBe("Presentation by City of Hope Orange County");
    }
    const rows = JSON.parse(readText("parsers/meeting/__fixtures__/onbase/search-rows-irvine-2026-07-24.json")) as readonly {
      readonly ID: number;
      readonly Name: string;
      readonly MeetingTypeName: string;
      readonly Time: string;
    }[];
    expect(rows.length).toBe(56);
    expect(rows[0]?.ID).toBe(4847);
    expect(rows[0]?.Name).toBe("FINANCE COMMISSION REGULAR MEETING");
  });

  it("Laserfiche Portal: reads Westminster folder entries fixture", () => {
    const parsed = JSON.parse(readText("clients/laserfiche-portal/fixtures/westminster-folder-2505098.entries.json")) as {
      readonly folderId: number;
      readonly entries: readonly { readonly id: number; readonly name: string }[];
    };
    expect(parsed.folderId).toBe(2505098);
    expect(parsed.entries.length).toBeGreaterThan(5);
  });

  it("Legistar: decodes City of Orange matter text and Huntington Beach cancellation event item", () => {
    const matter = decodeLegistarMatterText(
      readText("clients/legistar/fixtures/city-of-orange/matter-5553-text-6308.captured.json"),
    );
    expect(matter.plain).toContain("Orange County Commission on the Status of Women and Girls");
    const items = JSON.parse(
      readText("parsers/meeting/__fixtures__/legistar/event-items-huntingtonbeach-3960.captured.json"),
    ) as unknown[];
    const decoded = decodeLegistarEventItem(items[0]);
    expect(decoded.title).toContain("NOTICE OF CANCELLATION");
  });

  it("Agenda PDF: parses Los Alamitos cancellation notice PDF", async () => {
    const la = await itemizeAgendaPdf(readBytes("parsers/agenda-pdf/fixtures/los-alamitos-2023-10-16-file-3942.pdf"));
    expect(la.notice).not.toBeNull();
  });

  it("Synthetic multi-page packet PDF: extracts numbered items without shipping a real packet", async () => {
    const packetBytes = buildSyntheticPdf([
      [
        "CITY COUNCIL REGULAR MEETING AGENDA",
        "May 12, 2026 - 6:00 PM",
        "1. CALL TO ORDER",
        "2. APPROVAL OF MINUTES OF APRIL 28, 2026",
        "3. ADOPTION OF ANNUAL STREET MAINTENANCE BUDGET",
        "4. ADJOURNMENT",
      ],
      [
        "STAFF REPORT - ITEM 3",
        "Annual street resurfacing program for fiscal year 2026-27.",
      ],
    ]);
    const reading = await itemizeAgendaPdf(packetBytes);
    expect(reading.items.map((item) => item.number)).toContain("3.");
  });

  it("Synthetic Word .docx agenda: parses bold agenda headings in memory with zero .docx fixtures in git", () => {
    const documentXml = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
      "<w:body>",
      "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>CITY COUNCIL SPECIAL MEETING AGENDA</w:t></w:r></w:p>",
      "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>CALL TO ORDER</w:t></w:r></w:p>",
      "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>PUBLIC HEARINGS</w:t></w:r></w:p>",
      "<w:p><w:r><w:t>Annual street resurfacing program resolution.</w:t></w:r></w:p>",
      "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>ADJOURNMENT</w:t></w:r></w:p>",
      "</w:body></w:document>",
    ].join("");
    const docx = buildSyntheticZip([
      { name: "word/document.xml", content: documentXml },
    ]);
    const doc = readWordDocument(docx);
    expect(doc).not.toBeNull();
    const buildAttachment = (url: string, title: string): ParsedAttachment => ({
      title,
      url,
      pages: null,
      attachmentType: AttachmentKind.StaffReport,
      content: null,
      vaultDocId: null,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    });
    const agenda = itemizeWordAgenda(doc!, buildAttachment);
    expect(agenda.items.map((i) => i.title)).toEqual([
      "CALL TO ORDER",
      "PUBLIC HEARINGS",
      "ADJOURNMENT",
    ]);
  });
});
