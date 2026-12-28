import { describe, expect, it } from "vitest";

import { groupRows } from "../../../src/parsers/agenda-pdf/line-rows.js";
import type { PdfTextRun } from "@councilalerts/shared";

function run(x: number, y: number, height: number): PdfTextRun {
  return { text: "x", x, y, width: 4, height, font: "Helvetica" };
}

const RUNS_ON_ONE_BASELINE = 60_000;

describe("groupRows on a crowded baseline", () => {
  it("groups 60 000 runs on one baseline into one row, left to right, and the line below into its own", () => {
    const runs: PdfTextRun[] = [];

    for (let i = RUNS_ON_ONE_BASELINE; i > 0; i -= 1) {
      runs.push(run(i * 5, 100, i % 2 === 0 ? 10 : 12));
    }
    runs.push(run(5, 130, 10));

    const rows = groupRows(runs);

    expect(rows.map((row) => [row.y, row.runs.length])).toEqual([
      [100, RUNS_ON_ONE_BASELINE],
      [130, 1],
    ]);
    const xs = rows[0]?.runs.map((r) => r.x) ?? [];
    expect(xs[0]).toBe(5);
    expect(xs[xs.length - 1]).toBe(RUNS_ON_ONE_BASELINE * 5);
    expect(xs.every((x, i) => i === 0 || x > (xs[i - 1] ?? Number.POSITIVE_INFINITY))).toBe(true);
  });
});
