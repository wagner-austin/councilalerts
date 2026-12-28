import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createRealOcrClient,
  cutPages,
  DEFAULT_OCR_REQUEST_LIMITS,
  OcrPageTooLargeError,
} from "../../src/clients/doc-extract-ocr-client.js";
import { createRealHttpClient, HttpStatusError, startStubServer, type StubResponse, type StubServer } from "@councilalerts/shared";

const ANSWER = [
  '{"kind": "batch", "pages": {"0": {"rotation": 0, "words": [[0.1, 0.2, 0.3, 0.25, "AGENDA"]]}, "3": {"rotation": 90, "words": [[0.5, 0.1, 0.6, 0.12, "1."]]}}}',
  '{"kind": "batch", "pages": {"4": {"rotation": 0, "words": []}}}',
  '{"kind": "end", "batches": 2}',
  "",
].join("\n");

function wordsResponse(entries: readonly (readonly [number, string])[]): StubResponse {
  const pages: Record<string, { rotation: number; words: readonly (readonly [number, number, number, number, string])[] }> = {};
  for (const [page, value] of entries) {
    pages[String(page)] = { rotation: 0, words: [[0.1, 0.1, 0.2, 0.2, value]] };
  }
  return {
    status: 200,
    body: `${JSON.stringify({ kind: "batch", pages })}\n{"kind": "end", "batches": 1}\n`,
    contentType: "application/x-ndjson",
  };
}

function postedWidths(body: string | undefined): readonly string[] {
  return [...(body ?? "").matchAll(/\/MediaBox \[ 0 0 (\d+) 200 \]/gu)].map((match) => match[1] ?? "");
}

async function numberedPages(
  count: number,
  rectanglesForPage: (index: number) => number = () => 0,
): Promise<Uint8Array> {
  const source = await PDFDocument.create({ updateMetadata: false });
  for (let index = 0; index < count; index += 1) {
    const page = source.addPage([100 + index, 200]);
    const rectangles = rectanglesForPage(index);
    for (let rect = 0; rect < rectangles; rect += 1) {
      page.drawRectangle({
        x: ((rect * 17) + (index * 5)) % 90,
        y: ((rect * 29) + (index * 11)) % 180,
        width: 3 + (rect % 11),
        height: 2 + (rect % 7),
      });
    }
  }
  return source.save({ useObjectStreams: false });
}

async function sixPages(): Promise<Uint8Array> {
  return numberedPages(6);
}

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

describe("createRealOcrClient", () => {
  it("posts only the pages asked, cut from the PDF, and answers each page's words by its index in the PDF", async () => {

    stub.setResponse({ status: 200, body: ANSWER.replace('"3"', '"1"').replace('"4"', '"2"'), contentType: "application/x-ndjson" });
    const client = createRealOcrClient(
      `${stub.url}/`,
      "ocr-key",
      createRealHttpClient(),
      DEFAULT_OCR_REQUEST_LIMITS,
    );
    const pdf = await sixPages();

    const pages = await client.readPdfWords(pdf, [1, 4, 5]);

    expect([...pages]).toEqual([
      [1, { rotation: 0, words: [{ x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.25, value: "AGENDA" }] }],
      [4, { rotation: 90, words: [{ x0: 0.5, y0: 0.1, x1: 0.6, y1: 0.12, value: "1." }] }],
      [5, { rotation: 0, words: [] }],
    ]);
    const [request] = stub.recorded;
    expect([request?.method, request?.path, request?.headers["x-api-key"], postedWidths(request?.body)]).toEqual([
      "POST",
      "/ocr/pdf/words?pages=0,1,2",
      "ocr-key",
      ["101", "104", "105"],
    ]);

    stub.setResponse({ status: 200, body: '{"kind": "end", "batches": 0}\n', contentType: "application/x-ndjson" });
    expect((await client.readPdfWords(pdf, [0])).size).toBe(0);
    expect(postedWidths(stub.recorded[1]?.body)).toEqual(["100"]);
  });

  it("returns an empty map without parsing or posting when asked for no pages", async () => {
    const client = createRealOcrClient(
      stub.url,
      "ocr-key",
      createRealHttpClient(),
      DEFAULT_OCR_REQUEST_LIMITS,
    );

    const pages = await client.readPdfWords(new Uint8Array(), []);

    expect(pages.size).toBe(0);
    expect(stub.recorded).toEqual([]);
  });

  it("chunks requests past OCR_PDF_REQUEST_PAGES and merges answers by source page index", async () => {
    stub.queueResponses([
      wordsResponse([[0, "PAGE-0"], [9, "PAGE-9"]]),
      wordsResponse([[0, "PAGE-10"], [9, "PAGE-19"]]),
      wordsResponse([[0, "PAGE-20"], [2, "PAGE-22"]]),
    ]);
    const client = createRealOcrClient(
      stub.url,
      "ocr-key",
      createRealHttpClient(),
      DEFAULT_OCR_REQUEST_LIMITS,
    );
    const pdf = await numberedPages(23);
    const allPages = Array.from({ length: 23 }, (_unused, index) => index);

    const pages = await client.readPdfWords(pdf, allPages);

    expect(stub.recorded.map((request) => request.path)).toEqual([
      "/ocr/pdf/words?pages=0,1,2,3,4,5,6,7,8,9",
      "/ocr/pdf/words?pages=0,1,2,3,4,5,6,7,8,9",
      "/ocr/pdf/words?pages=0,1,2",
    ]);
    expect(stub.recorded.map((request) => postedWidths(request.body))).toEqual([
      ["100", "101", "102", "103", "104", "105", "106", "107", "108", "109"],
      ["110", "111", "112", "113", "114", "115", "116", "117", "118", "119"],
      ["120", "121", "122"],
    ]);
    expect([...pages.entries()].map(([index, page]) => [index, page.words[0]?.value])).toEqual([
      [0, "PAGE-0"],
      [9, "PAGE-9"],
      [10, "PAGE-10"],
      [19, "PAGE-19"],
      [20, "PAGE-20"],
      [22, "PAGE-22"],
    ]);
  });

  it("halves slices when a cut exceeds maxBodyBytes, stopping at the largest slice that fits", async () => {
    const pdf = await numberedPages(4, () => 40);
    const singleSizes = await Promise.all([0, 1, 2, 3].map(async (index) => (await cutPages(pdf, [index])).byteLength));
    const singleMax = Math.max(...singleSizes);
    const pairMax = Math.max(
      (await cutPages(pdf, [0, 1])).byteLength,
      (await cutPages(pdf, [2, 3])).byteLength,
    );
    const fourPagesBytes = (await cutPages(pdf, [0, 1, 2, 3])).byteLength;
    expect(singleMax).toBeLessThan(pairMax);
    expect(pairMax).toBeLessThan(fourPagesBytes);

    stub.queueResponses([
      wordsResponse([[0, "A0"], [1, "A1"]]),
      wordsResponse([[0, "A2"], [1, "A3"]]),
    ]);
    const pairClient = createRealOcrClient(stub.url, "ocr-key", createRealHttpClient(), {
      maxPagesPerRequest: 10,
      maxBodyBytes: pairMax,
    });
    const pairResult = await pairClient.readPdfWords(pdf, [0, 1, 2, 3]);
    expect(stub.recorded.map((request) => [request.path, postedWidths(request.body)])).toEqual([
      ["/ocr/pdf/words?pages=0,1", ["100", "101"]],
      ["/ocr/pdf/words?pages=0,1", ["102", "103"]],
    ]);
    expect(stub.recorded.every((request) => Number(request.headers["content-length"]) <= pairMax)).toBe(true);
    expect([...pairResult.entries()].map(([index, page]) => [index, page.words[0]?.value])).toEqual([
      [0, "A0"],
      [1, "A1"],
      [2, "A2"],
      [3, "A3"],
    ]);

    const priorCount = stub.recorded.length;
    stub.queueResponses([
      wordsResponse([[0, "S0"]]),
      wordsResponse([[0, "S1"]]),
      wordsResponse([[0, "S2"]]),
      wordsResponse([[0, "S3"]]),
    ]);
    const singleClient = createRealOcrClient(stub.url, "ocr-key", createRealHttpClient(), {
      maxPagesPerRequest: 10,
      maxBodyBytes: singleMax,
    });
    const singleResult = await singleClient.readPdfWords(pdf, [0, 1, 2, 3]);
    const singleRequests = stub.recorded.slice(priorCount);
    expect(singleRequests.map((request) => [request.path, postedWidths(request.body)])).toEqual([
      ["/ocr/pdf/words?pages=0", ["100"]],
      ["/ocr/pdf/words?pages=0", ["101"]],
      ["/ocr/pdf/words?pages=0", ["102"]],
      ["/ocr/pdf/words?pages=0", ["103"]],
    ]);
    expect(singleRequests.every((request) => Number(request.headers["content-length"]) <= singleMax)).toBe(true);
    expect([...singleResult.entries()].map(([index, page]) => [index, page.words[0]?.value])).toEqual([
      [0, "S0"],
      [1, "S1"],
      [2, "S2"],
      [3, "S3"],
    ]);
  });

  it("throws OcrPageTooLargeError naming the oversized source page without posting it", async () => {
    const pdf = await numberedPages(4, (index) => (index === 3 ? 200 : 0));
    const smallMax = Math.max(
      ...(await Promise.all([0, 1, 2].map(async (index) => (await cutPages(pdf, [index])).byteLength))),
    );
    const oversizedBytes = (await cutPages(pdf, [3])).byteLength;
    expect(oversizedBytes).toBeGreaterThan(smallMax);

    stub.setResponse(wordsResponse([[0, "SMALL"]]));
    const client = createRealOcrClient(stub.url, "ocr-key", createRealHttpClient(), {
      maxPagesPerRequest: 4,
      maxBodyBytes: smallMax,
    });

    const refused = await client.readPdfWords(pdf, [0, 1, 2, 3]).catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(OcrPageTooLargeError);
    expect(
      refused instanceof OcrPageTooLargeError
        ? [refused.code, refused.pageIndex, refused.byteLength, refused.maxBodyBytes, refused.message]
        : null,
    ).toEqual([
      "OCR_PAGE_TOO_LARGE",
      3,
      oversizedBytes,
      smallMax,
      `OCR_PAGE_TOO_LARGE: page 3 is ${String(oversizedBytes)} bytes, over the ${String(smallMax)}-byte OCR request body cap`,
    ]);
    expect(stub.recorded.every((request) => Number(request.headers["content-length"]) <= smallMax)).toBe(true);
    expect(stub.recorded.flatMap((request) => postedWidths(request.body))).not.toContain("103");
  });

  it.each([
    ["zero maxPagesPerRequest", { maxPagesPerRequest: 0, maxBodyBytes: 1024 }, /maxPagesPerRequest/],
    ["negative maxPagesPerRequest", { maxPagesPerRequest: -1, maxBodyBytes: 1024 }, /maxPagesPerRequest/],
    ["fractional maxPagesPerRequest", { maxPagesPerRequest: 1.5, maxBodyBytes: 1024 }, /maxPagesPerRequest/],
    ["zero maxBodyBytes", { maxPagesPerRequest: 10, maxBodyBytes: 0 }, /maxBodyBytes/],
    ["negative maxBodyBytes", { maxPagesPerRequest: 10, maxBodyBytes: -5 }, /maxBodyBytes/],
    ["NaN maxBodyBytes", { maxPagesPerRequest: 10, maxBodyBytes: Number.NaN }, /maxBodyBytes/],
  ])("refuses %s fail-closed at client construction", (_label, limits, message) => {
    expect(() => createRealOcrClient(stub.url, "ocr-key", createRealHttpClient(), limits)).toThrow(message);
  });

  it("refuses an answer naming a page past the cut", async () => {
    stub.setResponse({ status: 200, body: ANSWER, contentType: "application/x-ndjson" });
    const client = createRealOcrClient(
      stub.url,
      "ocr-key",
      createRealHttpClient(),
      DEFAULT_OCR_REQUEST_LIMITS,
    );

    await expect(client.readPdfWords(await sixPages(), [2, 3])).rejects.toThrow(
      "OCR answer names page 3 of a cut of 2 pages",
    );
  });

  it("refuses bytes pdf-lib cannot parse before posting anything", async () => {
    const client = createRealOcrClient(
      stub.url,
      "ocr-key",
      createRealHttpClient(),
      DEFAULT_OCR_REQUEST_LIMITS,
    );

    await expect(client.readPdfWords(new TextEncoder().encode("<html>Access Denied</html>"), [0])).rejects.toThrow(
      "No PDF header found",
    );
    expect(stub.recorded).toEqual([]);
  });

  it("throws the service's status and body for an answer that is not 2xx", async () => {
    stub.setResponse({ status: 401, body: '{"error": "bad key"}', contentType: "application/json" });
    const client = createRealOcrClient(
      stub.url,
      "wrong",
      createRealHttpClient(),
      DEFAULT_OCR_REQUEST_LIMITS,
    );

    const refused = await client.readPdfWords(await sixPages(), [0]).catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(HttpStatusError);
    expect(refused instanceof HttpStatusError ? [refused.status, refused.body] : null).toEqual([
      401,
      '{"error": "bad key"}',
    ]);
  });
});
