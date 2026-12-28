import type { OcrClient, OcrPageWords } from "@councilalerts/civic-sources";
import { OCR_PDF_REQUEST_PAGES } from "@councilalerts/civic-sources";
import { type OpenPdf, type PdfPageText, requireIndex } from "@councilalerts/shared";

export const OCR_FONT = "ocr";

let agendaOcr: OcrClient | undefined;

export function setAgendaOcr(client: OcrClient): void {
  agendaOcr = client;
}

export function resetAgendaOcr(): void {
  agendaOcr = undefined;
}

function requireAgendaOcr(): OcrClient {
  if (agendaOcr === undefined) {
    throw new Error("AGENDA_OCR_UNSET: an agenda page has no text layer and no OCR client is set (setAgendaOcr)");
  }
  return agendaOcr;
}

export function hasText(page: PdfPageText): boolean {
  return printsText(page.runs.map((run) => run.text).join(""));
}

export function printsText(text: string): boolean {
  const printed = text.trim();
  return printed !== "" && !PAGE_STAMP_ONLY.test(printed);
}

const PAGE_STAMP_ONLY = /^\d{1,4}$/;

const OVERLAY_SPAN_FRACTION = 0.25;

function typedOverScan(page: PdfPageText): boolean {
  const ys = page.runs.filter((run) => run.text.trim() !== "").map((run) => run.y);
  return Math.max(...ys) - Math.min(...ys) < OVERLAY_SPAN_FRACTION * page.height;
}

function scannedPage(opensOnScan: boolean): (page: PdfPageText) => boolean {
  return (page) => !hasText(page) || (opensOnScan && typedOverScan(page));
}

export function ocrPageText(page: PdfPageText, words: OcrPageWords | undefined): PdfPageText {
  if (words === undefined) {
    return page;
  }
  const turned = words.rotation % 180 !== 0;
  const width = turned ? page.height : page.width;
  const height = turned ? page.width : page.height;
  return {
    pageNumber: page.pageNumber,
    width,
    height,
    links: [],
    runs: words.words
      .filter((word) => word.value.trim() !== "")
      .map((word) => ({
        text: `${word.value} `,
        x: word.x0 * width,
        y: word.y1 * height,
        width: (word.x1 - word.x0) * width,
        height: (word.y1 - word.y0) * height,
        font: OCR_FONT,
      })),
  };
}

export function readingScans(pdf: OpenPdf, bytes: Uint8Array, lastPage: number): OpenPdf {
  const read = new Map<number, PdfPageText>();
  let scannedThrough = 0;
  const readPage = async (pageNumber: number): Promise<PdfPageText> => {
    const held = read.get(pageNumber);
    if (held !== undefined) {
      return held;
    }
    const page = await pdf.readPage(pageNumber);
    const scanned = scannedPage(scannedThrough > 0 || (pageNumber === 1 && !hasText(page)));
    if (!scanned(page) || pageNumber !== scannedThrough + 1 || pageNumber > lastPage) {
      return page;
    }
    const ocred = await readScanRun(pdf, bytes, page, lastPage, read, scanned);
    scannedThrough = pageNumber + ocred.length - 1;
    return requireIndex(ocred, 0, "OCR'd pages");
  };
  return { pageCount: pdf.pageCount, outline: pdf.outline, readPage, close: () => pdf.close() };
}

export function readingEveryPage(pdf: OpenPdf, bytes: Uint8Array, lastPage: number): OpenPdf {
  const read = new Map<number, PdfPageText>();
  const readPage = async (pageNumber: number): Promise<PdfPageText> => {
    const held = read.get(pageNumber);
    if (held !== undefined) {
      return held;
    }
    const page = await pdf.readPage(pageNumber);
    return requireIndex(await readScanRun(pdf, bytes, page, lastPage, read, () => true), 0, "OCR'd pages");
  };
  return { pageCount: pdf.pageCount, outline: pdf.outline, readPage, close: () => pdf.close() };
}

export function readingEveryScan(pdf: OpenPdf, bytes: Uint8Array): OpenPdf {
  return readingScansInRuns(pdf, bytes, () => pdf.pageCount);
}

export function readingEachScan(pdf: OpenPdf, bytes: Uint8Array): OpenPdf {
  return readingScansInRuns(pdf, bytes, (pageNumber) => pageNumber);
}

function readingScansInRuns(pdf: OpenPdf, bytes: Uint8Array, runEnd: (pageNumber: number) => number): OpenPdf {
  const read = new Map<number, PdfPageText>();
  let scans: Promise<(page: PdfPageText) => boolean> | undefined;
  const readPage = async (pageNumber: number): Promise<PdfPageText> => {
    const held = read.get(pageNumber);
    if (held !== undefined) {
      return held;
    }
    scans ??= pdf.readPage(1).then((first) => scannedPage(!hasText(first)));
    const scanned = await scans;
    const page = await pdf.readPage(pageNumber);
    if (!scanned(page)) {
      return page;
    }
    return requireIndex(await readScanRun(pdf, bytes, page, runEnd(pageNumber), read, scanned), 0, "OCR'd pages");
  };
  return { pageCount: pdf.pageCount, outline: pdf.outline, readPage, close: () => pdf.close() };
}

async function readScanRun(
  pdf: OpenPdf,
  bytes: Uint8Array,
  page: PdfPageText,
  lastPage: number,
  read: Map<number, PdfPageText>,
  scanned: (candidate: PdfPageText) => boolean,
): Promise<readonly PdfPageText[]> {
  const scans = [page];
  while (scans.length < OCR_PDF_REQUEST_PAGES && page.pageNumber + scans.length <= lastPage) {
    const next = await pdf.readPage(page.pageNumber + scans.length);
    if (!scanned(next)) {
      break;
    }
    scans.push(next);
  }
  const words = await requireAgendaOcr().readPdfWords(
    bytes,
    scans.map((scan) => scan.pageNumber - 1),
  );
  const ocred = scans.map((scan) => ocrPageText(scan, words.get(scan.pageNumber - 1)));
  for (const scan of ocred) {
    read.set(scan.pageNumber, scan);
  }
  return ocred;
}
