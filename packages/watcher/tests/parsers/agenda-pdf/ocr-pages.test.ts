import { afterEach, describe, expect, it } from "vitest";

import type { OcrClient, OcrPageWords } from "@councilalerts/civic-sources";
import type { OpenPdf, PdfPageText } from "@councilalerts/shared";
import {
  hasText,
  OCR_FONT,
  ocrPageText,
  readingEachScan,
  readingEveryScan,
  readingScans,
  resetAgendaOcr,
  setAgendaOcr,
} from "../../../src/parsers/agenda-pdf/ocr-pages.js";

function page(pageNumber: number, text: string): PdfPageText {
  return {
    pageNumber,
    width: 612,
    height: 792,
    links: [],
    runs: text === "" ? [] : text.split("\n").map((line, index) => ({ text: line, x: 72, y: 100 + 600 * index, width: 40, height: 12, font: "Arial" })),
  };
}

function fakePdf(texts: readonly string[]): { pdf: OpenPdf; reads: number[]; closed: boolean[] } {
  const reads: number[] = [];
  const closed: boolean[] = [];
  const pdf: OpenPdf = {
    pageCount: texts.length,
    outline: [{ title: "Agenda", pageNumber: null, children: [] }],
    async readPage(pageNumber) {
      reads.push(pageNumber);
      return page(pageNumber, texts[pageNumber - 1] ?? "");
    },
    async close() {
      closed.push(true);
    },
  };
  return { pdf, reads, closed };
}

function fakeOcr(): { client: OcrClient; asked: number[][] } {
  const asked: number[][] = [];
  const client: OcrClient = {
    async readPdfWords(_pdf, pageIndexes) {
      asked.push([...pageIndexes]);
      return new Map(
        pageIndexes.map((index): [number, OcrPageWords] => [
          index,
          { rotation: 0, words: [{ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.12, value: `P${String(index + 1)}` }] },
        ]),
      );
    },
  };
  return { client, asked };
}

const BYTES = new Uint8Array([37, 80, 68, 70]);

afterEach(() => {
  resetAgendaOcr();
});

describe("hasText", () => {
  it("reads a page whose runs are blanks as having none", () => {
    const blanks: PdfPageText = { ...page(1, ""), runs: [{ text: "  ", x: 72, y: 100, width: 6, height: 12, font: "Arial" }] };

    const twoBlanks: PdfPageText = { ...blanks, runs: [...blanks.runs, { text: " ", x: 72, y: 700, width: 3, height: 12, font: "Arial" }] };

    expect([hasText(page(1, "AGENDA")), hasText(page(1, "")), hasText(blanks), hasText(twoBlanks)]).toEqual([true, false, false, false]);
  });

  it("reads a scan stamped with its page number alone as having none, and a page number with words as text", () => {

    expect([hasText(page(1, "001")), hasText(page(2, " 054 ")), hasText(page(3, "12 MINUTES"))]).toEqual([false, false, true]);
  });
});

describe("ocrPageText", () => {
  it("places each word at its box in the page's points, a space after it, and drops a blank word", () => {
    const read = ocrPageText(page(3, ""), {
      rotation: 0,
      words: [
        { x0: 0.25, y0: 0.25, x1: 0.5, y1: 0.5, value: "CONSENT" },
        { x0: 0.75, y0: 0.25, x1: 1, y1: 0.5, value: " " },
      ],
    });

    expect(read).toEqual({
      pageNumber: 3,
      width: 612,
      height: 792,
      links: [],
      runs: [{ text: "CONSENT ", x: 153, y: 396, width: 153, height: 198, font: OCR_FONT }],
    });
  });

  it("reads a page turned 90 degrees as the page's height wide", () => {
    const read = ocrPageText(page(1, ""), { rotation: 90, words: [{ x0: 0.5, y0: 0.5, x1: 1, y1: 1, value: "A" }] });

    expect([read.width, read.height, read.runs[0]?.x, read.runs[0]?.y]).toEqual([792, 612, 396, 612]);
  });

  it("keeps the page as it was when the service could not read it", () => {
    const scan = page(2, "");

    expect(ocrPageText(scan, undefined)).toBe(scan);
  });
});

describe("readingScans", () => {
  it("reads the run of pages with no text that opens the PDF in one request, and each page once", async () => {
    const { pdf, reads } = fakePdf(["", "", "", "MINUTES\nADJOURNMENT", ""]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingScans(pdf, BYTES, 5);

    const texts = [];
    for (const pageNumber of [1, 2, 3, 4, 5, 2]) {
      texts.push((await scans.readPage(pageNumber)).runs.map((run) => run.text).join(""));
    }

    expect(texts).toEqual(["P1 ", "P2 ", "P3 ", "MINUTESADJOURNMENT", "", "P2 "]);
    expect(asked).toEqual([[0, 1, 2]]);
    expect(reads).toEqual([1, 2, 3, 4, 4, 5]);
  });

  it("reads a page typed over a scan by OCR once the PDF opens on a scan, in the run's one request", async () => {

    const { pdf } = fakePdf(["", "Persons wishing to speak", "AGENDA\nADJOURNMENT"]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingScans(pdf, BYTES, 3);

    const texts = [];
    for (const pageNumber of [1, 2, 3]) {
      texts.push((await scans.readPage(pageNumber)).runs.map((run) => run.text).join(""));
    }

    expect(texts).toEqual(["P1 ", "P2 ", "AGENDAADJOURNMENT"]);
    expect(asked).toEqual([[0, 1]]);
  });

  it("reads a band of text as the page's own when the PDF opens on text", async () => {
    const { pdf } = fakePdf(["AGENDA\nADJOURNMENT", "Persons wishing to speak"]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingScans(pdf, BYTES, 2);

    await scans.readPage(1);
    await scans.readPage(2);

    expect(asked).toEqual([]);
  });

  it("sends no page that follows a page with text", async () => {
    const { pdf } = fakePdf(["AGENDA", "", ""]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingScans(pdf, BYTES, 3);

    for (const pageNumber of [1, 2, 3]) {
      await scans.readPage(pageNumber);
    }

    expect(asked).toEqual([]);
  });

  it("asks ten pages at a time and goes on with the run, never past the agenda's last page", async () => {
    const { pdf } = fakePdf(Array.from({ length: 14 }, () => ""));
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingScans(pdf, BYTES, 12);

    for (let pageNumber = 1; pageNumber <= 13; pageNumber += 1) {
      await scans.readPage(pageNumber);
    }

    expect(asked).toEqual([[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [10, 11]]);
  });

  it("refuses a scanned page when no OCR client is set, rather than reading it as blank", async () => {
    const { pdf } = fakePdf([""]);

    await expect(readingScans(pdf, BYTES, 1).readPage(1)).rejects.toThrow(/^AGENDA_OCR_UNSET/);
  });

  it("passes the PDF's page count, outline and close through", async () => {
    const { pdf, closed } = fakePdf(["AGENDA", ""]);
    const scans = readingScans(pdf, BYTES, 2);

    await scans.close();

    expect([scans.pageCount, scans.outline, closed]).toEqual([2, pdf.outline, [true]]);
  });
});

describe("readingEveryScan", () => {
  it("reads each run of pages with no text wherever it falls, ten to a request, and each page once", async () => {
    const { pdf } = fakePdf(["AGENDA", "", "", "REPORT", ...Array.from({ length: 11 }, () => "")]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingEveryScan(pdf, BYTES);

    const texts = [];
    for (let pageNumber = 1; pageNumber <= 15; pageNumber += 1) {
      texts.push((await scans.readPage(pageNumber)).runs.map((run) => run.text).join(""));
    }
    await scans.readPage(3);
    await scans.close();

    expect([texts[0], texts[1], texts[3], texts[14]]).toEqual(["AGENDA", "P2 ", "REPORT", "P15 "]);
    expect(asked).toEqual([[1, 2], [4, 5, 6, 7, 8, 9, 10, 11, 12, 13], [14]]);
    expect([scans.pageCount, scans.outline]).toEqual([15, pdf.outline]);
  });

  it("reads a page typed over a scan by OCR, in its run, when the PDF opens on a scan", async () => {

    const { pdf } = fakePdf(["", "AGENDA\nADJOURNMENT", "Consent Calendar Items 1 - 4 were approved simultaneously.", ""]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingEveryScan(pdf, BYTES);

    const texts = [];
    for (const pageNumber of [3, 2, 4]) {
      texts.push((await scans.readPage(pageNumber)).runs.map((run) => run.text).join(""));
    }

    expect(texts).toEqual(["P3 ", "AGENDAADJOURNMENT", "P4 "]);
    expect(asked).toEqual([[2, 3]]);
  });

  it("keeps a band of text as the page's own when the PDF opens on text", async () => {
    const { pdf } = fakePdf(["AGENDA\nADJOURNMENT", "Consent Calendar Items 1 - 4 were approved simultaneously.", ""]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingEveryScan(pdf, BYTES);

    const band = (await scans.readPage(2)).runs.map((run) => run.text).join("");
    await scans.readPage(3);

    expect(band).toBe("Consent Calendar Items 1 - 4 were approved simultaneously.");
    expect(asked).toEqual([[2]]);
  });
});

describe("readingEachScan", () => {
  it("reads each page with no text it is asked for, one to a request and once, and a page with text as printed", async () => {
    const { pdf, closed } = fakePdf(["AGENDA", "", "", "REPORT", ""]);
    const { client, asked } = fakeOcr();
    setAgendaOcr(client);
    const scans = readingEachScan(pdf, BYTES);

    const texts = [];
    for (const pageNumber of [5, 2, 1, 4, 2]) {
      texts.push((await scans.readPage(pageNumber)).runs.map((run) => run.text).join(""));
    }
    await scans.close();

    expect(texts).toEqual(["P5 ", "P2 ", "AGENDA", "REPORT", "P2 "]);
    expect(asked).toEqual([[4], [1]]);
    expect([scans.pageCount, scans.outline, closed]).toEqual([5, pdf.outline, [true]]);
  });
});
