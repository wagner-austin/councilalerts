import {
  describe,
  expect,
  it,
} from "vitest";
import {
  decodeExtractionJobResponse,
} from "../../../src/clients/doc-extract-client.js";
import {
  HAPPY_BODY,
} from "./_harness.js";

import { installDocExtractFixture } from "./_harness.js";

installDocExtractFixture();

describe("decodeExtractionJobResponse", () => {
  it("decodes every field on a valid response", () => {
    const decoded = decodeExtractionJobResponse({
      job_id: "j1",
      status: "completed",
      title: "T",
      source: "s",
      category: "irvine.council.staff-report",
      file_key: "fk",
      pages_total: 5,
      pages_done: 5,
      document_id: "d",
      error: "",
      attempt_count: 2,
      priority: 1,
    });
    expect(decoded).toEqual({
      jobId: "j1",
      status: "completed",
      title: "T",
      source: "s",
      category: "irvine.council.staff-report",
      fileKey: "fk",
      pagesTotal: 5,
      pagesDone: 5,
      documentId: "d",
      error: "",
      attemptCount: 2,
      priority: 1,
    });
  });

  it("treats missing source / document_id / error as empty strings", () => {
    const decoded = decodeExtractionJobResponse({
      job_id: "j1",
      status: "queued",
      title: "T",
      category: "irvine.council.staff-report",
      file_key: "fk",
      pages_total: 0,
      pages_done: 0,
      attempt_count: 0,
      priority: 0,
    });
    expect(decoded.source).toBe("");
    expect(decoded.documentId).toBe("");
    expect(decoded.error).toBe("");
  });

  it("throws on missing attempt_count", () => {
    const body: Record<string, unknown> = {
      job_id: HAPPY_BODY.job_id,
      status: HAPPY_BODY.status,
      title: HAPPY_BODY.title,
      source: HAPPY_BODY.source,
      category: HAPPY_BODY.category,
      file_key: HAPPY_BODY.file_key,
      pages_total: HAPPY_BODY.pages_total,
      pages_done: HAPPY_BODY.pages_done,
    };
    expect(() => decodeExtractionJobResponse(body)).toThrow(
      "attempt_count must be a number",
    );
  });

  it("decodes every ExtractJobStatus value (canonical + 'completed_empty')", () => {

    for (const s of [
      "queued",
      "processing",
      "completed",
      "failed",
      "completed_empty",
    ]) {
      const decoded = decodeExtractionJobResponse({ ...HAPPY_BODY, status: s });
      expect(decoded.status).toBe(s);
    }
  });

  it("throws on a status outside the ExtractJobStatus set", () => {
    expect(() =>
      decodeExtractionJobResponse({ ...HAPPY_BODY, status: "weird" }),
    ).toThrow(
      'ExtractionJob.status must be one of "queued", "processing", "completed", "failed", "completed_empty", "parked", got "weird"',
    );
  });

  it("throws on missing required string fields", () => {
    const body: Record<string, unknown> = {
      job_id: HAPPY_BODY.job_id,
      status: HAPPY_BODY.status,
      source: HAPPY_BODY.source,
      category: HAPPY_BODY.category,
      file_key: HAPPY_BODY.file_key,
      pages_total: HAPPY_BODY.pages_total,
      pages_done: HAPPY_BODY.pages_done,
      document_id: HAPPY_BODY.document_id,
      error: HAPPY_BODY.error,
    };
    expect(() => decodeExtractionJobResponse(body)).toThrow();
  });

  it("throws on a non-numeric pages_total", () => {
    expect(() =>
      decodeExtractionJobResponse({ ...HAPPY_BODY, pages_total: "5" }),
    ).toThrow();
  });
});

