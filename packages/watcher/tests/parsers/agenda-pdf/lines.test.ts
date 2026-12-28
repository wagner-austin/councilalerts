import { describe, expect, it } from "vitest";

import type { PdfLink, PdfPageText, PdfTextRun } from "@councilalerts/shared";
import { buildPageLines, dropRunningFurniture } from "../../../src/parsers/agenda-pdf/lines.js";
import type { AgendaPdfLine } from "../../../src/parsers/agenda-pdf/lines.js";
import { OCR_FONT } from "../../../src/parsers/agenda-pdf/ocr-pages.js";

function run(text: string, x: number, y: number, font = "body"): PdfTextRun {
  return { text, x, y, width: 6 * text.length, height: 12, font };
}

function page(runs: readonly PdfTextRun[], links: readonly PdfLink[] = [], pageNumber = 1): PdfPageText {
  return { pageNumber, width: 612, height: 792, runs, links };
}

describe("buildPageLines", () => {
  it("reads runs a point apart on one baseline as one line, in reading order", () => {
    const lines = buildPageLines(
      page([run("Second line", 72, 400), run("Approval of Minutes", 108, 367.6), run("2.", 72, 367.1)]),
    );
    expect(lines.map((line) => [line.y, line.text])).toEqual([
      [367.1, "2. Approval of Minutes"],
      [400, "Second line"],
    ]);
  });

  const sized = (text: string, x: number, y: number, height: number): PdfTextRun => ({ text, x, y, width: 6 * text.length, height, font: "g_d0_f1" });

  it("measures a run against the tallest run's baseline of the row, not a speck's set higher, and reads no speck", () => {
    const lines = buildPageLines(
      page([
        sized("I", 578.88, 84.96, 2.52),
        sized(",", 584.64, 84.96, 2.52),
        sized("ITEMS FROM CITY ATTORNEY/AGENCY COUNSEL/AUTHORITY COUNSEL", 106.2, 89.64, 14.04),
        sized("13.", 70.2, 90, 9),
        sized("Ms. HongDao Nguyen, City Attorney, expressed her gratitude", 106.2, 118.08, 15.12),
      ]),
    );
    expect(lines.map((line) => [line.y, line.text])).toEqual([
      [89.64, "13. ITEMS FROM CITY ATTORNEY/AGENCY COUNSEL/AUTHORITY COUNSEL"],
      [118.08, "Ms. HongDao Nguyen, City Attorney, expressed her gratitude"],
    ]);
  });

  it("keeps a small mark that sits on the line's baseline, and a lone small line", () => {
    const lines = buildPageLines(
      page([
        sized("COUNSEL", 106.2, 89.64, 14.04),
        sized(".", 160, 89.64, 2.52),
        sized("1", 400, 300, 2.52),
      ]),
    );
    expect(lines.map((line) => [line.y, line.text])).toEqual([
      [89.64, "COUNSEL ."],
      [300, "1"],
    ]);
  });

  it("splits a line at a gap wider than its height into tab-separated segments", () => {
    const [line] = buildPageLines(page([run("Approval of Minutes", 108, 200), run("(City Clerk)", 480, 200)]));
    expect(line?.segments).toEqual([
      { left: 108, right: 222, text: "Approval of Minutes" },
      { left: 480, right: 552, text: "(City Clerk)" },
    ]);
    expect([line?.left, line?.right, line?.text]).toEqual([108, 552, "Approval of Minutes (City Clerk)"]);
  });

  it("splits at a drawn tab however near the next run starts", () => {
    const tab: PdfTextRun = { text: " ", x: 114, y: 300, width: 11.4, height: 13, font: "body" };
    const [line] = buildPageLines(page([run("1", 108, 300), tab, run("Public Safety Workshop", 126, 300)]));
    expect(line?.segments.map((segment) => segment.text)).toEqual(["1", "Public Safety Workshop"]);
  });

  it("joins a word space drawn as a narrow run, a gap past a word space, and touching runs", () => {
    const space: PdfTextRun = { text: " ", x: 132, y: 100, width: 0.8, height: 12, font: "body" };
    const lines = buildPageLines(
      page([
        run("CONSENT", 90, 100),
        space,
        run("CALENDAR", 133, 100),
        run("(12", 186, 100),
        run("Item", 208, 100),
        run("s)", 232, 100),
      ]),
    );
    expect(lines.map((line) => line.text)).toEqual(["CONSENT CALENDAR (12 Items)"]);
  });

  it("collapses the spaces inside a run and trims the segment", () => {
    const [line] = buildPageLines(page([run("  CALL   TO ORDER ", 72, 100)]));
    expect(line?.segments.map((segment) => segment.text)).toEqual(["CALL TO ORDER"]);
  });

  it("skips spaces drawn before any text, a row of only spaces and empty runs", () => {
    const lead: PdfTextRun = { text: " ", x: 60, y: 100, width: 10, height: 12, font: "body" };
    const blank: PdfTextRun = { text: "   ", x: 72, y: 150, width: 18, height: 12, font: "body" };
    const empty: PdfTextRun = { text: "", x: 72, y: 200, width: 0, height: 0, font: "body" };
    const lines = buildPageLines(page([lead, run("ROLL CALL", 72, 100), blank, empty]));
    expect(lines.map((line) => line.text)).toEqual(["ROLL CALL"]);
  });

  it("keeps the fonts the line's first and last characters are drawn in", () => {
    const [line] = buildPageLines(
      page([run("Pledge", 108, 100, "bold"), run("(Administration)", 400, 100, "italic")]),
    );
    expect([line?.firstFont, line?.lastFont]).toEqual(["bold", "italic"]);
  });

  it("carries the URL of every link overlapping the line once, and no other", () => {
    const report: PdfLink = { url: "https://example.org/report", left: 100, right: 300, top: 190, bottom: 202 };
    const again: PdfLink = { ...report, left: 250, right: 320 };
    const below: PdfLink = { url: "https://example.org/below", left: 100, right: 300, top: 205, bottom: 215 };
    const above: PdfLink = { url: "https://example.org/above", left: 100, right: 300, top: 170, bottom: 186 };
    const aside: PdfLink = { url: "https://example.org/aside", left: 500, right: 560, top: 190, bottom: 202 };
    const before: PdfLink = { url: "https://example.org/before", left: 20, right: 60, top: 190, bottom: 202 };
    const [line] = buildPageLines(
      page([run("Approval of Council Minutes", 108, 200)], [report, again, below, above, aside, before]),
    );
    expect(line?.links).toEqual(["https://example.org/report"]);
  });

  it("joins a skewed scan's OCR'd rows whose words fill each other's gaps into one line", () => {

    const lines = buildPageLines(
      page([
        run("Billboards on", 75, 370, OCR_FONT),
        run("and/or Private Properties", 220, 370, OCR_FONT),
        run("2.", 54, 375, OCR_FONT),
        run("City-owned", 157, 375, OCR_FONT),
        run("Assistant to the City Manager", 73, 386, OCR_FONT),
      ]),
    );
    expect(lines.map((line) => line.text)).toEqual([
      "2. Billboards on City-owned and/or Private Properties",
      "Assistant to the City Manager",
    ]);
  });

  it("keeps rows apart when a word of one overlaps a word of the other, or either is a text layer's", () => {
    const overlapping = buildPageLines(page([run("Approval of", 72, 370, OCR_FONT), run("Minutes", 100, 375, OCR_FONT)]));
    const drawn = buildPageLines(page([run("Billboards on", 75, 370), run("City-owned", 146, 375)]));
    expect([overlapping.length, drawn.length]).toEqual([2, 2]);
  });

  it("stamps each line with its page's number and size", () => {
    const [line] = buildPageLines(page([run("ADJOURNMENT", 72, 100)], [], 4));
    expect([line?.pageNumber, line?.pageWidth, line?.pageHeight, line?.height]).toEqual([4, 612, 792, 12]);
  });
});

function pageLines(pageNumber: number, runs: readonly PdfTextRun[]): readonly AgendaPdfLine[] {
  return buildPageLines(page(runs, [], pageNumber));
}

describe("dropRunningFurniture", () => {
  it("drops a header and a footer repeated at one height on two pages, digits folded", () => {
    const lines = [
      ...pageLines(1, [run("May 3, 2022 / Page 1", 72, 40), run("CALL TO ORDER", 72, 300), run("Page 1", 300, 760)]),
      ...pageLines(2, [run("May 3, 2022 / Page 2", 72, 41), run("ROLL CALL", 72, 300), run("Page 2", 300, 762)]),
    ];
    expect(dropRunningFurniture(lines).map((line) => line.text)).toEqual(["CALL TO ORDER", "ROLL CALL"]);
  });

  it("keeps a line repeated in the page's body, and a band line printed once", () => {
    const lines = [
      ...pageLines(1, [run("CITY OF LA PALMA", 72, 40), run("PUBLIC COMMENTS", 72, 300)]),
      ...pageLines(2, [run("PUBLIC COMMENTS", 72, 300)]),
    ];
    expect(dropRunningFurniture(lines).map((line) => line.text)).toEqual([
      "CITY OF LA PALMA",
      "PUBLIC COMMENTS",
      "PUBLIC COMMENTS",
    ]);
  });

  it("drops a band line printing its own page's number at any height, and keeps one naming another page", () => {

    const lines = [
      ...pageLines(1, [run("CALL TO ORDER", 72, 300), run("Page 1", 280, 760)]),
      ...pageLines(2, [run("ROLL CALL", 72, 300), run("Page 2", 283, 742), run("Page 736", 72, 770)]),
      ...pageLines(3, [run("ADJOURNMENT", 72, 300), run("Page 3 of 4", 283, 30), run("Page 3", 283, 400)]),
    ];
    expect(dropRunningFurniture(lines).map((line) => [line.pageNumber, line.text])).toEqual([
      [1, "CALL TO ORDER"],
      [2, "ROLL CALL"],
      [2, "Page 736"],
      [3, "ADJOURNMENT"],
      [3, "Page 3"],
    ]);
  });

  it("keeps a band line repeated at another height", () => {
    const lines = [
      ...pageLines(1, [run("AGENDA", 72, 30)]),
      ...pageLines(2, [run("AGENDA", 72, 80)]),
    ];
    expect(dropRunningFurniture(lines).map((line) => [line.pageNumber, line.text])).toEqual([
      [1, "AGENDA"],
      [2, "AGENDA"],
    ]);
  });
});
