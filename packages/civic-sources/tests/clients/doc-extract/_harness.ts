import {
  afterEach,
  beforeEach,
} from "vitest";
import { type StubServer, startStubServer } from "@councilalerts/shared";

export const SAMPLE_TENANT_ID = "00000000-0000-0000-00ca-000000000001";

export const HAPPY_BODY = Object.freeze({
  job_id: "job-uuid-1",
  status: "queued",
  title: "Test Doc",
  source: "https://example.com",
  category: "general",
  file_key: "test.pdf",
  pages_total: 0,
  pages_done: 0,
  document_id: "",
  error: "",
  attempt_count: 0,
  priority: 0,
});

export const COMPLETED_BODY = Object.freeze({
  ...HAPPY_BODY,
  status: "completed",
  pages_total: 10,
  pages_done: 10,
  document_id: "doc-uuid-x",
});

export let stub: StubServer;

export function installDocExtractFixture(): void {
  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });
}
