import { describe, expect, it } from "vitest";
import {
  CALIFORNIA_TENANT_ID,
  closePool,
  createPgPool,
  getPool,
  setHooks,
} from "@councilalerts/db";
import {
  CategorySlug,
  ExtractJobStatus,
  MeetingPlatform,
  SourceType,
  createRealHttpClient,
  startStubServer,
} from "@councilalerts/shared";
import { readFile, readdir } from "node:fs/promises";
import { createLocalExtractClient } from "../src/local-extract-client.js";
import { createNoopOcrClient } from "../src/noop-ocr-client.js";
import { createNoopTranscriberClient } from "../src/noop-transcribe-client.js";
import { buildPageListingUrl } from "../src/clients/wordpress-year-pages/client.js";
import { runCollectorOnce } from "../src/collector.js";

function buildMinimalPdf(pageText: string): Buffer {
  const escaped = pageText
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
  const streamContent =
    pageText.length > 0 ? `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET\n` : "";
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${String(Buffer.byteLength(streamContent, "ascii"))} >>\nstream\n${streamContent}endstream\nendobj\n`,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "ascii"));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, "ascii");
  body += `xref\n0 ${String(objects.length + 1)}\n`;
  body += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xrefStart)}\n%%EOF\n`;
  return Buffer.from(body, "ascii");
}

describe("standalone collector fallback clients", () => {
  it("logs once per run when optional transcription and OCR services are unset", async () => {
    const transcribeLogs: string[] = [];
    const transcriber = createNoopTranscriberClient({
      info: (msg) => transcribeLogs.push(msg),
    });
    const r1 = await transcriber.submitJob({
      tenantId: CALIFORNIA_TENANT_ID,
      title: "Regular Meeting",
      audioUrl: "https://example.com/video/1",
      meetingId: 1,
      category: CategorySlug.IrvineCouncilTranscript,
      watcherRunId: null,
    });
    const r2 = await transcriber.submitUnavailable({
      tenantId: CALIFORNIA_TENANT_ID,
      title: "Regular Meeting 2",
      bodySlug: "council",
      meetingDate: "2026-06-15",
      meetingId: 2,
      category: CategorySlug.IrvineCouncilTranscript,
      watcherRunId: null,
    });
    expect(r1.status).toBe("completed_empty");
    expect(r2.status).toBe("completed_empty");
    expect(transcribeLogs).toHaveLength(1);
    expect(transcribeLogs[0]).toContain("TRANSCRIBE_API_URL is unset");

    const ocrLogs: string[] = [];
    const ocr = createNoopOcrClient({ info: (msg) => ocrLogs.push(msg) });
    expect((await ocr.readPdfWords(new Uint8Array([1, 2, 3]), [0])).size).toBe(0);
    expect((await ocr.readPdfWords(new Uint8Array([1, 2, 3]), [1])).size).toBe(0);
    expect(ocrLogs).toHaveLength(1);
    expect(ocrLogs[0]).toContain("EXTRACT_OCR_URL is unset");
  });

  it("extracts text-bearing PDFs locally and skips image-only PDFs with one warning", async () => {
    const stub = await startStubServer();
    try {
      const textPdf = buildMinimalPdf("Municipal Park Lighting Upgrade Report");
      const emptyPdf = buildMinimalPdf("");
      stub.setResponsesByPath(
        new Map([
          [
            "/files/text.pdf",
            { status: 200, body: textPdf, contentType: "application/pdf" },
          ],
          [
            "/files/scanned.pdf",
            { status: 200, body: emptyPdf, contentType: "application/pdf" },
          ],
        ]),
      );

      const infos: string[] = [];
      const warns: string[] = [];
      const httpClient = createRealHttpClient();
      const fakePool = {
        connect: async () => {
          throw new Error("should not open DB for empty PDF");
        },
        query: async () => ({ rows: [], rowCount: 0 }),
        end: async () => undefined,
      };
      const localExtract = createLocalExtractClient(httpClient, fakePool, {
        info: (m) => infos.push(m),
        warn: (m) => warns.push(m),
      });

      const emptyRes1 = await localExtract.submitJobFromUrl({
        title: "Scanned Packet 1",
        downloadUrl: `${stub.url}/files/scanned.pdf`,
        source: `${stub.url}/files/scanned.pdf`,
        category: CategorySlug.IrvineCouncilAttachment,
        tenantId: CALIFORNIA_TENANT_ID,
        metadata: {},
        watcherRunId: null,
        priority: 0,
      });
      const emptyRes2 = await localExtract.submitJobFromUrl({
        title: "Scanned Packet 2",
        downloadUrl: `${stub.url}/files/scanned.pdf`,
        source: `${stub.url}/files/scanned.pdf`,
        category: CategorySlug.IrvineCouncilAttachment,
        tenantId: CALIFORNIA_TENANT_ID,
        metadata: {},
        watcherRunId: null,
        priority: 0,
      });
      expect(emptyRes1.status).toBe(ExtractJobStatus.CompletedEmpty);
      expect(emptyRes2.status).toBe(ExtractJobStatus.CompletedEmpty);
      expect(infos).toHaveLength(1);
      expect(infos[0]).toContain("EXTRACT_API_URL is unset");
      expect(warns).toHaveLength(1);
      expect(warns[0]).toContain("OCR is skipped");
    } finally {
      await stub.stop();
    }
  });
});

describe.skipIf((process.env["DATABASE_URL"] ?? "") === "")(
  "standalone collector end-to-end against PostgreSQL 16",
  () => {
    it("collects meetings, items, links, and local PDF text with optional services unset and serves archive_search", async () => {
      const databaseUrl = process.env["DATABASE_URL"] ?? "";
      const stub = await startStubServer();
      try {
        const agendaPdfBytes = buildMinimalPdf(
          "CITY COUNCIL REGULAR MEETING AGENDA JUNE 15, 2026 ITEM 4.1 MUNICIPAL PARK LIGHTING UPGRADE",
        );
        const reportPdfBytes = buildMinimalPdf(
          "Municipal Park Lighting Upgrade Fiscal Impact Report",
        );
        const agendaUrl = `${stub.url}/documents/2026-06-15-agenda.pdf`;
        const attachmentUrl = `${stub.url}/documents/2026-06-15-report.pdf`;
        const listingUrl = new URL(buildPageListingUrl(stub.url, 1));
        const listingPath = `${listingUrl.pathname}${listingUrl.search}`;
        const wpPages = JSON.stringify([
          {
            id: 101,
            parent: 0,
            slug: "city-council-agendas-minutes-2026",
            link: `${stub.url}/city-council-agendas-minutes-2026/`,
            title: { rendered: "City Council Agendas & Minutes 2026" },
            content: {
              rendered:
                `<p><strong>Regular City Council Meeting - June 15, 2026</strong></p>` +
                `<p><a href="${agendaUrl}">Agenda</a> | ` +
                `<a href="${attachmentUrl}">Park Lighting Supplemental Report</a></p>`,
            },
          },
        ]);

        stub.setResponsesByPath(
          new Map([
            [
              listingPath,
              {
                status: 200,
                body: wpPages,
                contentType: "application/json",
                headers: {
                  "X-WP-Total": "1",
                  "X-WP-TotalPages": "1",
                },
              },
            ],
            [
              "/documents/2026-06-15-agenda.pdf",
              { status: 200, body: agendaPdfBytes, contentType: "application/pdf" },
            ],
            [
              "/documents/2026-06-15-report.pdf",
              { status: 200, body: reportPdfBytes, contentType: "application/pdf" },
            ],
          ]),
        );

        setHooks({
          createPool: createPgPool,
          readFile: (path: string) => readFile(path, "utf8"),
          readDir: (path: string) => readdir(path),
        });
        const pool = getPool();
        await pool.query(
          `INSERT INTO mtg_bodies (tenant_id, name, slug, view_id, body_type, platform, jurisdiction)
           VALUES ($1::uuid, 'City Council', 'council', NULL, 'council', $2, 'laguna-woods')
           ON CONFLICT (tenant_id, jurisdiction, slug) DO NOTHING`,
          [CALIFORNIA_TENANT_ID, MeetingPlatform.WordpressYearPages],
        );
        await pool.query(
          `INSERT INTO watcher_configs (tenant_id, name, source_type, source_config, actions, poll_interval_minutes, enabled)
           VALUES ($1::uuid, 'standalone-smoke-wordpress', $2, $3::jsonb, $4::jsonb, 0, true)
           ON CONFLICT (tenant_id, name) DO UPDATE
             SET source_config = EXCLUDED.source_config,
                 actions = EXCLUDED.actions,
                 enabled = true`,
          [
            CALIFORNIA_TENANT_ID,
            SourceType.WordpressYearPagesStructural,
            JSON.stringify({
              baseUrl: stub.url,
              titlePattern: "^City Council Agendas(?: & Minutes)? (\\d{4})$",
              jurisdiction: "laguna-woods",
              bodySlug: "council",
            }),
            JSON.stringify([
              {
                type: "ingest_meeting",
                config: {
                  platform: "wordpress-year-pages",
                  jurisdiction: "laguna-woods",
                },
              },
              {
                type: "extract_pdf",
                config: {
                  source: "attachments",
                  category: "laguna-woods.council.attachment",
                },
              },
              {
                type: "extract_pdf",
                config: {
                  source: "agenda",
                  category: "laguna-woods.council.agenda",
                },
              },
              {
                type: "link_meeting_documents",
                config: { jurisdiction: "laguna-woods", bodySlug: "council" },
              },
            ]),
          ],
        );
        await closePool();

        await runCollectorOnce(
          {
            DATABASE_URL: databaseUrl,
          },
          CALIFORNIA_TENANT_ID,
        );

        setHooks({
          createPool: createPgPool,
          readFile: (path: string) => readFile(path, "utf8"),
          readDir: (path: string) => readdir(path),
        });
        const verifyPool = getPool();
        const meetings = await verifyPool.query(
          `SELECT id, name, date::text AS date FROM mtg_meetings WHERE date = '2026-06-15'`,
        );
        expect(meetings.rows.length).toBeGreaterThanOrEqual(1);

        const items = await verifyPool.query(
          `SELECT title FROM mtg_agenda_items`,
        );
        expect(items.rows.length).toBeGreaterThanOrEqual(1);

        const attachments = await verifyPool.query(
          `SELECT vault_doc_id FROM mtg_attachments WHERE url = $1`,
          [attachmentUrl],
        );
        expect(attachments.rows.length).toBeGreaterThanOrEqual(1);
        expect(attachments.rows[0]?.["vault_doc_id"]).toBeTruthy();

        const search = await verifyPool.query(
          `SELECT document_id, title, snippet, meeting_links
             FROM public.archive_search(
               'lighting & upgrade',
               NULL::halfvec(384),
               10,
               0,
               NULL::date,
               NULL::text,
               ARRAY['laguna-woods']::text[],
               NULL::text,
               ARRAY['laguna-woods.council.attachment', 'laguna-woods.council.agenda']::text[],
               'relevance'
             )`,
        );
        expect(search.rows.length).toBeGreaterThanOrEqual(1);
        expect(String(search.rows[0]?.["snippet"] ?? "")).toContain("Lighting");
        await closePool();
      } finally {
        await stub.stop();
      }
    }, 60_000);
  },
);
