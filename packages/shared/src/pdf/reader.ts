import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

import { requireRecord } from "../validation/predicates.js";
import { requireArrayOf, requireIndex, requireNumber, requireString } from "../validation/require.js";

export interface PdfTextRun {

  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;

  readonly height: number;
  readonly font: string;
}

export interface PdfLink {
  readonly url: string;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface PdfPageText {

  readonly pageNumber: number;
  readonly width: number;
  readonly height: number;

  readonly runs: readonly PdfTextRun[];
  readonly links: readonly PdfLink[];
}

export interface PdfOutlineEntry {
  readonly title: string;

  readonly pageNumber: number | null;

  readonly children: readonly PdfOutlineEntry[];
}

export interface OpenPdf {
  readonly pageCount: number;

  readonly outline: readonly PdfOutlineEntry[];

  readPage(pageNumber: number): Promise<PdfPageText>;

  close(): Promise<void>;
}

export interface PagePoint {
  (x: number, y: number): readonly [number, number];
}

export interface PdfjsTextItem {
  readonly str: string;
  readonly transform: readonly unknown[];
  readonly width: number;
  readonly height: number;
  readonly fontName: string;
}

const PDF_SIGNATURE: Uint8Array = new TextEncoder().encode("%PDF-");

const PDFJS_ERRORS_ONLY = 0;

export function isPdfBytes(bytes: Uint8Array): boolean {
  return PDF_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

export function decodePdfRef(value: unknown): string {
  const ref = requireRecord(value, "pdf ref");
  return `${String(requireNumber(ref["num"], "pdf ref num"))} ${String(requireNumber(ref["gen"], "pdf ref gen"))} R`;
}

export function decodePdfRefKey(value: unknown): string | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  return typeof Reflect.get(value, "num") === "number" ? decodePdfRef(value) : null;
}

function destinationTarget(entry: Readonly<Record<string, unknown>>): unknown {
  const dest: unknown = entry["dest"];
  return Array.isArray(dest) ? dest[0] : null;
}

async function pageNumbersByRef(doc: PDFDocumentProxy): Promise<ReadonlyMap<string, number>> {
  const numbers = new Map<string, number>();
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    numbers.set(decodePdfRef((await doc.getPage(pageNumber)).ref), pageNumber);
  }
  return numbers;
}

export function decodePdfOutlineEntry(
  entry: Readonly<Record<string, unknown>>,
  pageNumbers: ReadonlyMap<string, number>,
): PdfOutlineEntry {
  const key = decodePdfRefKey(destinationTarget(entry));
  const pageNumber = key === null ? undefined : pageNumbers.get(key);
  return {
    title: requireString(entry["title"], "pdf outline title"),
    pageNumber: pageNumber === undefined ? null : pageNumber,
    children: requireArrayOf(entry["items"], "pdf outline items", requireRecord).map((child) =>
      decodePdfOutlineEntry(child, pageNumbers),
    ),
  };
}

export function decodePdfOutline(raw: unknown, pageNumbers: ReadonlyMap<string, number>): readonly PdfOutlineEntry[] {
  if (raw === null) {
    return [];
  }
  return requireArrayOf(raw, "pdf outline", requireRecord).map((entry) => decodePdfOutlineEntry(entry, pageNumbers));
}

function isUrlLink(annotation: Readonly<Record<string, unknown>>): boolean {
  return annotation["subtype"] === "Link" && typeof annotation["url"] === "string";
}

export function decodePdfLink(annotation: Readonly<Record<string, unknown>>, toPage: PagePoint): PdfLink {
  const rect = requireArrayOf(annotation["rect"], "pdf link rect", requireNumber);
  const [x1, y1] = toPage(requireIndex(rect, 0, "pdf link rect"), requireIndex(rect, 1, "pdf link rect"));
  const [x2, y2] = toPage(requireIndex(rect, 2, "pdf link rect"), requireIndex(rect, 3, "pdf link rect"));
  return {
    url: requireString(annotation["url"], "pdf link url"),
    left: Math.min(x1, x2),
    right: Math.max(x1, x2),
    top: Math.min(y1, y2),
    bottom: Math.max(y1, y2),
  };
}

export function decodePdfLinks(raw: unknown, toPage: PagePoint): readonly PdfLink[] {
  return requireArrayOf(raw, "pdf annotations", requireRecord)
    .filter(isUrlLink)
    .map((annotation) => decodePdfLink(annotation, toPage));
}

export function decodePdfTextRun(item: PdfjsTextItem, toPage: PagePoint): PdfTextRun {
  const [x, y] = toPage(requireNumber(item.transform[4], "text run origin"), requireNumber(item.transform[5], "text run origin"));
  return { text: item.str, x, y, width: item.width, height: item.height, font: item.fontName };
}

export function decodePdfViewportPoint(point: readonly unknown[]): readonly [number, number] {
  return [
    requireNumber(requireIndex(point, 0, "viewport point"), "viewport point"),
    requireNumber(requireIndex(point, 1, "viewport point"), "viewport point"),
  ];
}

export async function openPdf(bytes: Uint8Array): Promise<OpenPdf> {
  if (!isPdfBytes(bytes)) {
    throw new Error(
      `AGENDA_PDF_NOT_PDF: the ${String(bytes.length)} bytes start ` +
        `${JSON.stringify(Buffer.from(bytes.subarray(0, PDF_SIGNATURE.length)).toString("latin1"))}, not %PDF-`,
    );
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: PDFJS_ERRORS_ONLY });
  const doc = await task.promise;
  const rawOutline: unknown = await doc.getOutline();
  const outline = decodePdfOutline(rawOutline, await pageNumbersByRef(doc));
  const readPage = async (pageNumber: number): Promise<PdfPageText> => {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const toPage: PagePoint = (x, y) => decodePdfViewportPoint(viewport.convertToViewportPoint(x, y));
    const content = await page.getTextContent();

    const runs = content.items.filter((item) => "str" in item).map((item) => decodePdfTextRun(item, toPage));
    const links = decodePdfLinks(await page.getAnnotations(), toPage);
    return { pageNumber, width: viewport.width, height: viewport.height, runs, links };
  };
  return {
    pageCount: doc.numPages,
    outline,
    readPage,
    close: async (): Promise<void> => {
      await task.destroy();
    },
  };
}
