import { PDFDocument } from "pdf-lib";
import { type HttpClient, HttpStatusError, requireIndex, requirePositiveInteger } from "@councilalerts/shared";
import { decodeOcrWordsAnswer, OCR_PDF_REQUEST_PAGES, type OcrClient, type OcrPageWords } from "@councilalerts/civic-sources";

export const OCR_PDF_WORDS_PATH = "/ocr/pdf/words";

export const OCR_MAX_BODY_BYTES = 128 * 1024 * 1024;

export interface OcrRequestLimits {

  readonly maxPagesPerRequest: number;

  readonly maxBodyBytes: number;
}

export const DEFAULT_OCR_REQUEST_LIMITS: OcrRequestLimits = Object.freeze({
  maxPagesPerRequest: OCR_PDF_REQUEST_PAGES,
  maxBodyBytes: OCR_MAX_BODY_BYTES,
});

export class OcrPageTooLargeError extends Error {

  public readonly code = "OCR_PAGE_TOO_LARGE";

  public readonly pageIndex: number;

  public readonly byteLength: number;

  public readonly maxBodyBytes: number;

  public constructor(pageIndex: number, byteLength: number, maxBodyBytes: number) {
    super(
      `OCR_PAGE_TOO_LARGE: page ${String(pageIndex)} is ${String(byteLength)} bytes, ` +
        `over the ${String(maxBodyBytes)}-byte OCR request body cap`,
    );
    this.name = "OcrPageTooLargeError";
    this.pageIndex = pageIndex;
    this.byteLength = byteLength;
    this.maxBodyBytes = maxBodyBytes;
  }
}

const API_KEY_HEADER = "x-api-key";

const parsedSources = new WeakMap<Uint8Array, Promise<PDFDocument>>();

function parsedSource(pdf: Uint8Array): Promise<PDFDocument> {
  const known = parsedSources.get(pdf);
  if (known !== undefined) {
    return known;
  }
  const parsing = PDFDocument.load(pdf, { updateMetadata: false });
  parsedSources.set(pdf, parsing);
  return parsing;
}

export async function cutPages(pdf: Uint8Array, pageIndexes: readonly number[]): Promise<Uint8Array> {
  const source = await parsedSource(pdf);
  const cut = await PDFDocument.create({ updateMetadata: false });
  for (const page of await cut.copyPages(source, [...pageIndexes])) {
    cut.addPage(page);
  }
  return cut.save({ useObjectStreams: false });
}

function requireValidOcrLimits(limits: OcrRequestLimits): OcrRequestLimits {
  return {
    maxPagesPerRequest: requirePositiveInteger(limits.maxPagesPerRequest, "maxPagesPerRequest"),
    maxBodyBytes: requirePositiveInteger(limits.maxBodyBytes, "maxBodyBytes"),
  };
}

export function createRealOcrClient(
  baseUrl: string,
  apiKey: string,
  http: HttpClient,
  limits: OcrRequestLimits,
): OcrClient {
  const validatedLimits = requireValidOcrLimits(limits);
  const root = baseUrl.replace(/\/+$/u, "");
  return {
    async readPdfWords(pdf, pageIndexes): Promise<ReadonlyMap<number, OcrPageWords>> {
      if (pageIndexes.length === 0) {
        return new Map();
      }
      const queue: (readonly number[])[] = [];
      for (let offset = 0; offset < pageIndexes.length; offset += validatedLimits.maxPagesPerRequest) {
        queue.push(pageIndexes.slice(offset, offset + validatedLimits.maxPagesPerRequest));
      }
      const pages = new Map<number, OcrPageWords>();
      for (let slice = queue.shift(); slice !== undefined; slice = queue.shift()) {
        const body = await cutPages(pdf, slice);
        if (body.byteLength > validatedLimits.maxBodyBytes) {
          if (slice.length === 1) {
            throw new OcrPageTooLargeError(
              requireIndex(slice, 0, "OCR page slice"),
              body.byteLength,
              validatedLimits.maxBodyBytes,
            );
          }
          const mid = Math.floor(slice.length / 2);
          queue.unshift(slice.slice(0, mid), slice.slice(mid));
          continue;
        }
        const url = `${root}${OCR_PDF_WORDS_PATH}?pages=${slice.map((_, at) => at).join(",")}`;
        const response = await http.post(url, {
          headers: { [API_KEY_HEADER]: apiKey, "content-type": "application/pdf" },
          body,
        });
        if (response.status < 200 || response.status >= 300) {
          throw new HttpStatusError(`OCR service ${url} answered ${String(response.status)}`, response.status, response.body);
        }
        for (const [at, page] of decodeOcrWordsAnswer(response.body)) {
          const index = slice[at];
          if (index === undefined) {
            throw new Error(`OCR answer names page ${String(at)} of a cut of ${String(slice.length)} pages`);
          }
          pages.set(index, page);
        }
      }
      return pages;
    },
  };
}
