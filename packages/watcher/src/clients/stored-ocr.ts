import { sha256Hex } from "@councilalerts/shared";
import type { OcrClient, OcrPageWords } from "@councilalerts/civic-sources";

export interface OcrPageStore {

  read(pdfSha256: string, pageIndexes: readonly number[]): Promise<ReadonlyMap<number, OcrPageWords>>;

  record(pdfSha256: string, pages: ReadonlyMap<number, OcrPageWords>): Promise<void>;
}

const digests = new WeakMap<Uint8Array, string>();

export function pdfSha256(pdf: Uint8Array): string {
  const known = digests.get(pdf);
  if (known !== undefined) {
    return known;
  }
  const digest = sha256Hex(pdf);
  digests.set(pdf, digest);
  return digest;
}

export function createStoredOcrClient(service: OcrClient, store: OcrPageStore): OcrClient {
  return {
    async readPdfWords(pdf, pageIndexes): Promise<ReadonlyMap<number, OcrPageWords>> {
      const digest = pdfSha256(pdf);
      const held = await store.read(digest, pageIndexes);
      const unread = pageIndexes.filter((index) => !held.has(index));
      if (unread.length === 0) {
        return held;
      }
      const read = await service.readPdfWords(pdf, unread);
      await store.record(digest, read);
      return new Map([...held, ...read]);
    },
  };
}
