import { describe, expect, it } from "vitest";

import {
  buildObpaDateWindows,
  OBPA_ARCHIVE_FLOOR_YEAR,
  OBPA_FUTURE_YEARS,
  OBPA_WINDOW_YEARS,
} from "../../../src/clients/onbase/date-windows.js";
import type { ObpaDateWindow } from "../../../src/clients/onbase/date-windows.js";

function yearOf(iso: string): number {
  return Number(iso.slice(0, 4));
}

describe("buildObpaDateWindows", () => {
  it("starts at the archive floor and reaches the future horizon", () => {
    const w = buildObpaDateWindows(2026);
    const first = w[w.length - 1];
    const last = w[0];
    if (first === undefined || last === undefined) {
      throw new Error("expected a non-empty window list");
    }
    expect(yearOf(first.fromDate)).toBe(OBPA_ARCHIVE_FLOOR_YEAR);
    expect(yearOf(last.toDate)).toBe(2026 + OBPA_FUTURE_YEARS);
  });

  it("returns windows newest-first", () => {
    const w = buildObpaDateWindows(2026);
    const froms = w.map((x) => yearOf(x.fromDate));
    const descending = [...froms].sort((a, b) => b - a);
    expect(froms).toEqual(descending);
  });

  it("leaves no gap between consecutive windows", () => {

    const ordered = [...buildObpaDateWindows(2026)].reverse();
    const gaps: string[] = [];
    for (let i = 1; i < ordered.length; i++) {
      const prev = ordered[i - 1];
      const cur = ordered[i];
      if (prev === undefined || cur === undefined) continue;
      if (yearOf(cur.fromDate) !== yearOf(prev.toDate) + 1) {
        gaps.push(`${prev.toDate} -> ${cur.fromDate}`);
      }
    }
    expect(gaps).toEqual([]);
  });

  it("keeps every window at or under the configured span", () => {
    const oversized = buildObpaDateWindows(2026).filter(
      (w: ObpaDateWindow) =>
        yearOf(w.toDate) - yearOf(w.fromDate) + 1 > OBPA_WINDOW_YEARS,
    );
    expect(oversized).toEqual([]);
  });

  it("covers 1972 and 1990 — the years the old hardcoded floors excluded", () => {

    const w = buildObpaDateWindows(2026);
    for (const year of [1972, 1985, 1989]) {
      const covering = w.filter(
        (x) => yearOf(x.fromDate) <= year && year <= yearOf(x.toDate),
      );
      expect(covering.length).toBe(1);
    }
  });

  it("emits ISO instants the OBPA endpoint accepts verbatim", () => {
    for (const w of buildObpaDateWindows(2026)) {
      expect(w.fromDate).toMatch(/^\d{4}-01-01T00:00:00\.000Z$/);
      expect(w.toDate).toMatch(/^\d{4}-12-31T23:59:59\.000Z$/);
    }
  });

  it("clamps the final window rather than overshooting the horizon", () => {

    for (const year of [2025, 2026, 2027]) {
      const w = buildObpaDateWindows(year);
      const newest = w[0];
      if (newest === undefined) throw new Error("empty window list");
      expect(yearOf(newest.toDate)).toBe(year + OBPA_FUTURE_YEARS);
    }
  });

  it("rejects a non-integer year", () => {
    expect(() => buildObpaDateWindows(2026.5)).toThrow(
      /currentYear must be an integer/,
    );
  });

  it("rejects a year before the archive floor", () => {
    expect(() => buildObpaDateWindows(OBPA_ARCHIVE_FLOOR_YEAR - 1)).toThrow(
      /precedes the archive floor/,
    );
  });

  it("still produces one window when the year equals the floor", () => {
    const w = buildObpaDateWindows(OBPA_ARCHIVE_FLOOR_YEAR);
    expect(w.length).toBeGreaterThanOrEqual(1);
    const oldest = w[w.length - 1];
    if (oldest === undefined) throw new Error("empty window list");
    expect(yearOf(oldest.fromDate)).toBe(OBPA_ARCHIVE_FLOOR_YEAR);
  });
});
