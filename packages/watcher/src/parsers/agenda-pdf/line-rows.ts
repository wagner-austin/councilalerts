import { OCR_FONT } from "./ocr-pages.js";
import { createRunningMedian } from "./running-median.js";
import type { RunningMedian } from "./running-median.js";

import type { PdfTextRun } from "@councilalerts/shared";

const SAME_BASELINE_FRACTION = 0.35;

const SAME_BASELINE_FLOOR = 2;

const SPECK_FRACTION = 0.25;

const OUTSIZED_RATIO = 2;

export interface Row {

  readonly y: number;

  height: number;

  baseline: number;

  readonly runs: PdfTextRun[];
}

export function groupRows(runs: readonly PdfTextRun[]): readonly Row[] {
  const sorted = [...runs].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Row[] = [];
  let heights: RunningMedian = createRunningMedian();
  for (const run of sorted) {
    const current = rows[rows.length - 1];
    if (current !== undefined) {
      const tolerance = Math.max(
        SAME_BASELINE_FLOOR,
        SAME_BASELINE_FRACTION * Math.max(run.height, heights.median()),
      );
      if (Math.abs(run.y - current.baseline) <= tolerance) {
        if (run.height > current.height && !isOutsized(run, current.runs)) {
          current.height = run.height;
          current.baseline = run.y;
        }
        current.runs.push(run);
        heights.add(run.height);
        continue;
      }
    }
    rows.push({ y: run.y, height: run.height, baseline: run.y, runs: [run] });
    heights = createRunningMedian();
    heights.add(run.height);
  }
  const joined = joinSkewedOcrRows(rows).map(withoutSpecks);
  for (const row of joined) {
    row.runs.sort((a, b) => a.x - b.x);
  }
  return joined;
}

function isOutsized(run: PdfTextRun, runs: readonly PdfTextRun[]): boolean {
  const peers = runs.filter((other) => other.height >= SPECK_FRACTION * run.height);
  if (peers.length === 0) {
    return false;
  }
  const heights = createRunningMedian();
  for (const peer of peers) {
    heights.add(peer.height);
  }
  return run.height > OUTSIZED_RATIO * heights.median();
}

function withoutSpecks(row: Row): Row {
  const runs = row.runs.filter((run) => run.height >= SPECK_FRACTION * row.height || row.baseline - run.y <= run.height);
  if (runs.length === row.runs.length) {
    return row;
  }
  return { y: runs.reduce((top, run) => Math.min(top, run.y), row.baseline), height: row.height, baseline: row.baseline, runs };
}

const SKEWED_ROW_FRACTION = 0.6;

function joinSkewedOcrRows(rows: readonly Row[]): Row[] {
  const joined: Row[] = [];
  for (const row of rows) {
    const above = joined[joined.length - 1];
    if (above !== undefined && isSkewedTwin(above, row)) {
      for (const run of row.runs) {
        above.runs.push(run);
      }
      above.height = Math.max(above.height, row.height);
      continue;
    }
    joined.push(row);
  }
  return joined;
}

function isSkewedTwin(above: Row, row: Row): boolean {
  const ocred = (candidate: Row): boolean => candidate.runs.every((run) => run.font === OCR_FONT);
  if (!ocred(above) || !ocred(row) || row.y - above.y > SKEWED_ROW_FRACTION * Math.max(above.height, row.height)) {
    return false;
  }
  return row.runs.every((run) => above.runs.every((other) => run.x >= other.x + other.width || run.x + run.width <= other.x));
}
