import { isRecord, requireArrayOf, requireNumber, requireString } from "@councilalerts/shared";

export const OCR_PDF_REQUEST_PAGES = 10;

const PAGE_INDEX = /^\d+$/u;

export interface OcrWord {

  readonly x0: number;

  readonly y0: number;

  readonly x1: number;

  readonly y1: number;

  readonly value: string;
}

export interface OcrPageWords {

  readonly rotation: number;

  readonly words: readonly OcrWord[];
}

export interface OcrClient {

  readPdfWords(pdf: Uint8Array, pageIndexes: readonly number[]): Promise<ReadonlyMap<number, OcrPageWords>>;
}

function decodeWord(raw: unknown, field: string): OcrWord {
  if (!Array.isArray(raw) || raw.length !== 5) {
    throw new Error(`${field} must be [x0, y0, x1, y1, value]`);
  }
  const [x0, y0, x1, y1, value]: readonly unknown[] = raw;
  return {
    x0: requireNumber(x0, `${field}.x0`),
    y0: requireNumber(y0, `${field}.y0`),
    x1: requireNumber(x1, `${field}.x1`),
    y1: requireNumber(y1, `${field}.y1`),
    value: requireString(value, `${field}.value`),
  };
}

interface EncodedOcrPageWords {

  readonly rotation: number;

  readonly words: readonly (readonly [number, number, number, number, string])[];
}

function encodeWord(word: OcrWord): readonly [number, number, number, number, string] {
  return [word.x0, word.y0, word.x1, word.y1, word.value];
}

export function decodeOcrPageWords(raw: unknown, field: string): OcrPageWords {
  if (!isRecord(raw)) {
    throw new Error(`${field} must be an object`);
  }
  return {
    rotation: requireNumber(raw["rotation"], `${field}.rotation`),
    words: requireArrayOf(raw["words"], `${field}.words`, decodeWord),
  };
}

export function encodeOcrPageWords(page: OcrPageWords): EncodedOcrPageWords {
  return {
    rotation: page.rotation,
    words: page.words.map(encodeWord),
  };
}

export function decodeOcrWordsAnswer(body: string): ReadonlyMap<number, OcrPageWords> {
  const pages = new Map<number, OcrPageWords>();
  let batches = 0;
  for (const [index, text] of body.split("\n").entries()) {
    if (text === "") {
      continue;
    }
    const line: unknown = JSON.parse(text);
    if (!isRecord(line)) {
      throw new Error(`OCR answer line ${String(index)} must be an object`);
    }
    const kind = requireString(line["kind"], `OCR answer line ${String(index)}.kind`);
    if (kind === "end") {
      const counted = requireNumber(line["batches"], `OCR answer line ${String(index)}.batches`);
      if (counted !== batches) {
        throw new Error(`OCR_STREAM_TRUNCATED: the closing line counts ${String(counted)} batches, ${String(batches)} were read`);
      }
      return pages;
    }
    if (kind !== "batch" || !isRecord(line["pages"])) {
      throw new Error(`OCR answer line ${String(index)} is neither a batch nor the closing line`);
    }
    batches += 1;
    for (const [key, page] of Object.entries(line["pages"])) {
      if (!PAGE_INDEX.test(key)) {
        throw new Error(`OCR answer line ${String(index)} names page ${key}, not a 0-based page index`);
      }
      pages.set(Number(key), decodeOcrPageWords(page, `OCR answer page ${key}`));
    }
  }
  throw new Error(`OCR_STREAM_TRUNCATED: the answer ended after ${String(batches)} batches with no closing line`);
}
