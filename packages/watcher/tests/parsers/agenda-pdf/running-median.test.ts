import { describe, expect, it } from "vitest";

import { createRunningMedian } from "../../../src/parsers/agenda-pdf/running-median.js";

function sortedMedian(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted[Math.floor((sorted.length - 1) / 2)];
  if (middle === undefined) {
    throw new Error("no values");
  }
  return middle;
}

function sequence(length: number): readonly number[] {
  const values: number[] = [];
  let state = 12345;
  for (let i = 0; i < length; i += 1) {
    state = (state * 1103515245 + 12345) % 2147483648;
    values.push(state % 40);
  }
  return values;
}

describe("createRunningMedian", () => {
  it("refuses to name the median of no numbers", () => {
    expect(() => createRunningMedian().median()).toThrow(/a running median's numbers/);
  });

  it("names the lower middle after every addition, as sorting the numbers added would", () => {
    const median = createRunningMedian();
    const added: number[] = [];
    const disagreements: string[] = [];
    for (const value of sequence(500)) {
      median.add(value);
      added.push(value);
      if (median.median() !== sortedMedian(added)) {
        disagreements.push(`after ${String(added.length)}: ${String(median.median())} vs ${String(sortedMedian(added))}`);
      }
    }
    expect(disagreements).toEqual([]);
    expect(added).toHaveLength(500);
  });

  it("keeps the median of numbers added in rising and in falling order", () => {
    const rising = createRunningMedian();
    const falling = createRunningMedian();
    for (let i = 1; i <= 9; i += 1) {
      rising.add(i);
      falling.add(10 - i);
    }
    expect([rising.median(), falling.median()]).toEqual([5, 5]);
    rising.add(10);
    falling.add(0);
    expect([rising.median(), falling.median()]).toEqual([5, 4]);
  });
});
