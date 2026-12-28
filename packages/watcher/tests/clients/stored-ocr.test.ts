import { describe, expect, it } from "vitest";

import type { OcrClient, OcrPageWords } from "@councilalerts/civic-sources";
import { createStoredOcrClient, pdfSha256, type OcrPageStore } from "../../src/clients/stored-ocr.js";
import { sha256Hex } from "@councilalerts/shared";

function pageWords(index: number): OcrPageWords {
  return { rotation: 0, words: [{ x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.25, value: `page-${String(index)}` }] };
}

function countingService(asked: number[][], unrenderable: readonly number[] = []): OcrClient {
  return {
    async readPdfWords(_pdf, pageIndexes): Promise<ReadonlyMap<number, OcrPageWords>> {
      asked.push([...pageIndexes]);
      return new Map(pageIndexes.filter((index) => !unrenderable.includes(index)).map((index) => [index, pageWords(index)]));
    },
  };
}

function mapStore(held: Map<string, OcrPageWords>, recorded: string[][]): OcrPageStore {
  return {
    async read(sha, pageIndexes): Promise<ReadonlyMap<number, OcrPageWords>> {
      const found = new Map<number, OcrPageWords>();
      for (const index of pageIndexes) {
        const page = held.get(`${sha}:${String(index)}`);
        if (page !== undefined) {
          found.set(index, page);
        }
      }
      return found;
    },
    async record(sha, pages): Promise<void> {
      recorded.push([...pages.keys()].map((index) => `${sha}:${String(index)}`));
      for (const [index, page] of pages) {
        held.set(`${sha}:${String(index)}`, page);
      }
    },
  };
}

const PACKET = new TextEncoder().encode("%PDF-1.7 a scanned packet");
const PACKET_SHA = sha256Hex(PACKET);

describe("createStoredOcrClient", () => {
  it("asks the service once for a page, recording it, and answers a second read from the store", async () => {
    const asked: number[][] = [];
    const recorded: string[][] = [];
    const held = new Map<string, OcrPageWords>();
    const client = createStoredOcrClient(countingService(asked), mapStore(held, recorded));

    const first = await client.readPdfWords(PACKET, [0, 1, 2]);

    const second = await createStoredOcrClient(countingService(asked), mapStore(held, recorded)).readPdfWords(PACKET, [0, 1, 2]);

    expect([...first]).toEqual([[0, pageWords(0)], [1, pageWords(1)], [2, pageWords(2)]]);
    expect(second).toEqual(first);
    expect(asked).toEqual([[0, 1, 2]]);
    expect(recorded).toEqual([[`${PACKET_SHA}:0`, `${PACKET_SHA}:1`, `${PACKET_SHA}:2`]]);
  });

  it("asks the service only for the pages the store lacks, and answers every page asked", async () => {
    const asked: number[][] = [];
    const recorded: string[][] = [];
    const held = new Map([[`${PACKET_SHA}:4`, pageWords(4)]]);
    const client = createStoredOcrClient(countingService(asked), mapStore(held, recorded));

    const pages = await client.readPdfWords(PACKET, [3, 4, 5]);

    expect(asked).toEqual([[3, 5]]);
    expect(recorded).toEqual([[`${PACKET_SHA}:3`, `${PACKET_SHA}:5`]]);
    expect(new Map(pages)).toEqual(new Map([[3, pageWords(3)], [4, pageWords(4)], [5, pageWords(5)]]));
  });

  it("records no page the service could not render, so the next read asks for it again", async () => {
    const asked: number[][] = [];
    const recorded: string[][] = [];
    const held = new Map<string, OcrPageWords>();
    const store = mapStore(held, recorded);

    const pages = await createStoredOcrClient(countingService(asked, [7]), store).readPdfWords(PACKET, [6, 7]);
    await createStoredOcrClient(countingService(asked), store).readPdfWords(PACKET, [6, 7]);

    expect([...pages.keys()]).toEqual([6]);
    expect(asked).toEqual([[6, 7], [7]]);
    expect(recorded).toEqual([[`${PACKET_SHA}:6`], [`${PACKET_SHA}:7`]]);
  });

  it("records nothing when the service's request fails, and lets the failure through", async () => {
    const recorded: string[][] = [];
    const failing: OcrClient = {
      async readPdfWords(): Promise<ReadonlyMap<number, OcrPageWords>> {
        throw new Error("OCR_STREAM_TRUNCATED: the answer ended after 0 batches with no closing line");
      },
    };

    await expect(
      createStoredOcrClient(failing, mapStore(new Map(), recorded)).readPdfWords(PACKET, [0]),
    ).rejects.toThrow(/^OCR_STREAM_TRUNCATED/);
    expect(recorded).toEqual([]);
  });

  it("keeps two PDFs' pages apart", async () => {
    const asked: number[][] = [];
    const recorded: string[][] = [];
    const store = mapStore(new Map(), recorded);
    const other = new TextEncoder().encode("%PDF-1.7 another packet");

    await createStoredOcrClient(countingService(asked), store).readPdfWords(PACKET, [0]);
    await createStoredOcrClient(countingService(asked), store).readPdfWords(other, [0]);

    expect(asked).toEqual([[0], [0]]);
    expect(recorded.flat()).toEqual([`${PACKET_SHA}:0`, `${pdfSha256(other)}:0`]);
  });
});

describe("pdfSha256", () => {
  it("is the SHA-256 of the whole bytes, the same for equal bytes in another array and for a second ask", () => {
    expect(pdfSha256(PACKET)).toBe(PACKET_SHA);
    expect(pdfSha256(PACKET)).toBe(PACKET_SHA);
    expect(pdfSha256(Uint8Array.from(PACKET))).toBe(PACKET_SHA);
    expect(PACKET_SHA).toMatch(/^[0-9a-f]{64}$/u);
  });
});
