import { randomUUID } from "node:crypto";
import type {
  ExtractClient,
  ExtractionJobResponse,
  SubmitExtractJobFromUrlParams,
} from "@councilalerts/civic-sources";
import {
  insertDocumentWithDedup,
  storeDocumentPages,
  withTenantTransaction,
  type DbPool,
} from "@councilalerts/db";
import {
  ExtractJobStatus,
  HttpStatusError,
  isPdfBytes,
  openPdf,
  type HttpClient,
} from "@councilalerts/shared";

export interface LocalExtractLogger {
  readonly info: (message: string) => void;
  readonly warn: (message: string) => void;
}

const DEFAULT_NOTICE =
  "EXTRACT_API_URL is unset: extracting text-bearing PDFs locally with pdfjs-dist; " +
  "scanned/image PDFs without a text layer and WAF-protected downloads are skipped.";

async function extractPdfTextPages(
  bytes: Uint8Array,
  span?: { readonly first: number; readonly last: number },
): Promise<readonly string[]> {
  const doc = await openPdf(bytes);
  try {
    const first = span !== undefined ? Math.max(1, span.first) : 1;
    const last = span !== undefined ? Math.min(doc.pageCount, span.last) : doc.pageCount;
    const pages: string[] = [];
    for (let pageNumber = first; pageNumber <= last; pageNumber++) {
      const page = await doc.readPage(pageNumber);
      const text = page.runs.map((run) => run.text).join(" ").replace(/\s+/gu, " ").trim();
      pages.push(text);
    }
    return pages;
  } finally {
    await doc.close();
  }
}

export function createLocalExtractClient(
  httpClient: HttpClient,
  pool: DbPool,
  logger: LocalExtractLogger,
): ExtractClient {
  const jobs = new Map<string, ExtractionJobResponse>();
  let noticeLogged = false;
  let scannedSkipLogged = false;

  function logNoticeOnce(): void {
    if (!noticeLogged) {
      noticeLogged = true;
      logger.info(DEFAULT_NOTICE);
    }
  }

  function logScannedSkipOnce(): void {
    if (!scannedSkipLogged) {
      scannedSkipLogged = true;
      logger.warn(
        "EXTRACT_API_URL is unset: encountered a scanned or image-only PDF with no embedded text layer; OCR is skipped.",
      );
    }
  }

  return {
    submitJob: async (params) => {
      logNoticeOnce();
      const jobId = randomUUID();
      const response: ExtractionJobResponse = {
        jobId,
        status: ExtractJobStatus.CompletedEmpty,
        title: params.title,
        source: params.source,
        category: params.category,
        fileKey: params.fileKey,
        pagesTotal: 0,
        pagesDone: 0,
        documentId: "",
        error: "EXTRACT_API_URL is unset; fileKey-based extraction is unavailable locally.",
        attemptCount: 1,
        priority: params.priority ?? 0,
      };
      jobs.set(jobId, response);
      return response;
    },

    submitJobFromUrl: async (params: SubmitExtractJobFromUrlParams) => {
      logNoticeOnce();
      const jobId = randomUUID();
      const response = await httpClient.get(params.downloadUrl, {
        ...(params.downloadHeaders !== undefined ? { headers: params.downloadHeaders } : {}),
      });
      if (response.status < 200 || response.status >= 300) {
        throw new HttpStatusError(
          `Download ${params.downloadUrl} failed with HTTP ${String(response.status)}`,
          response.status,
          "",
        );
      }
      const bytes = response.bytes;
      if (!isPdfBytes(bytes)) {
        throw new HttpStatusError(
          `Unsupported content type at ${params.downloadUrl}: not a PDF`,
          415,
          "",
        );
      }
      const pages = await extractPdfTextPages(bytes, params.pages);
      const hasText = pages.some((page) => page.length > 0);
      if (!hasText) {
        logScannedSkipOnce();
        const emptyJob: ExtractionJobResponse = {
          jobId,
          status: ExtractJobStatus.CompletedEmpty,
          title: params.title,
          source: params.downloadUrl,
          category: params.category,
          fileKey: params.downloadUrl,
          pagesTotal: pages.length,
          pagesDone: pages.length,
          documentId: "",
          error: "PDF has no embedded text layer and EXTRACT_API_URL is unset.",
          attemptCount: 1,
          priority: params.priority ?? 0,
        };
        jobs.set(jobId, emptyJob);
        return emptyJob;
      }
      const canonicalSource =
        params.source.length > 0 ? params.source : params.downloadUrl;
      const rawMeetingDate =
        params.metadata["meetingDate"] ?? params.metadata["meeting_date"];
      const meetingDate =
        typeof rawMeetingDate === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(rawMeetingDate)
          ? rawMeetingDate
          : null;
      const categoryParts = params.category.split(".");
      const txResult = await withTenantTransaction(pool, params.tenantId, async (client) => {
        await client.query(
          `INSERT INTO document_categories (slug, jurisdiction, body, doc_type, description, tenant_id)
           VALUES ($1, $2, $3, $4, '', $5::uuid)
           ON CONFLICT (slug) DO NOTHING`,
          [
            params.category,
            categoryParts[0] ?? "",
            categoryParts[1] ?? "",
            categoryParts[2] ?? "",
            params.tenantId,
          ],
        );
        const inserted = await insertDocumentWithDedup(client, {
          tenantId: params.tenantId,
          title: params.title,
          source: canonicalSource,
          format: "pdf",
          category: params.category,
          metadata: params.metadata ?? {},
          pages,
          meetingDate,
        });
        await storeDocumentPages(client, {
          tenantId: params.tenantId,
          documentId: inserted.document.id,
          pages: pages.map((content, index) => ({
            pageNumber: index + 1,
            content,
          })),
        });
        return inserted.document.id;
      });
      if (!txResult.ok) {
        throw new Error(txResult.error);
      }
      const completed: ExtractionJobResponse = {
        jobId,
        status: ExtractJobStatus.Completed,
        title: params.title,
        source: canonicalSource,
        category: params.category,
        fileKey: canonicalSource,
        pagesTotal: pages.length,
        pagesDone: pages.length,
        documentId: txResult.value,
        error: "",
        attemptCount: 1,
        priority: params.priority ?? 0,
      };
      jobs.set(jobId, completed);
      return completed;
    },

    getJobStatus: async (params) => jobs.get(params.jobId),

    getQueuePosition: async (params) => {
      if (!jobs.has(params.jobId)) return undefined;
      return { jobId: params.jobId, queuePosition: 0 };
    },

    fetchWafFile: async (fileUrl: string) => {
      logNoticeOnce();
      const response = await httpClient.get(fileUrl);
      if (response.status < 200 || response.status >= 300) {
        throw new HttpStatusError(
          `Direct fetch of ${fileUrl} failed with HTTP ${String(response.status)} (EXTRACT_API_URL is unset)`,
          response.status,
          "",
        );
      }
      return response.bytes;
    },
  };
}
