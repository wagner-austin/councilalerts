import { describe, expect, it } from "vitest";
import { mapBoundedConcurrency } from "../src/bounded-concurrency.js";

function createDeferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason: Error) => void;
} {
  let resolveFn: ((value: T) => void) | undefined;
  let rejectFn: ((reason: Error) => void) | undefined;
  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  return {
    promise,
    resolve: (value: T): void => {
      resolveFn?.(value);
    },
    reject: (reason: Error): void => {
      rejectFn?.(reason);
    },
  };
}

describe("mapBoundedConcurrency", () => {
  it("preserves exact input order even when later items resolve first and enforces the bound", async () => {
    const inputs = ["a", "b", "c", "d", "e", "f", "g"];
    const concurrency = 3;
    let inFlight = 0;
    let peak = 0;
    const seenIndices: number[] = [];

    const out = await mapBoundedConcurrency(inputs, concurrency, async (item, index) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      seenIndices.push(index);

      const delayMs = (inputs.length - index) * 4;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      inFlight -= 1;
      return `${String(index)}:${item}`;
    });

    expect(out).toEqual(["0:a", "1:b", "2:c", "3:d", "4:e", "5:f", "6:g"]);
    expect(Object.isFrozen(out)).toBe(true);
    expect(peak).toBe(concurrency);
    expect(inFlight).toBe(0);
    expect(seenIndices).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("caps worker count to items.length when items are fewer than concurrency", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapBoundedConcurrency([10, 20], 8, async (n) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return n * 2;
    });

    expect(out).toEqual([20, 40]);
    expect(peak).toBe(2);
  });

  it("returns an empty frozen array without calling fn when items is empty", async () => {
    let calls = 0;
    const out = await mapBoundedConcurrency<number, number>([], 4, async (n) => {
      calls += 1;
      return n;
    });

    expect(out).toEqual([]);
    expect(Object.isFrozen(out)).toBe(true);
    expect(calls).toBe(0);
  });

  it("fails on the first rejection and starts no further queued items", async () => {
    const deferreds = [
      createDeferred<string>(),
      createDeferred<string>(),
      createDeferred<string>(),
      createDeferred<string>(),
    ];
    const started: number[] = [];

    const run = mapBoundedConcurrency([0, 1, 2, 3], 2, (idx) => {
      started.push(idx);
      const d = deferreds[idx];
      if (d === undefined) {
        return Promise.reject(new Error(`unexpected index ${String(idx)}`));
      }
      return d.promise;
    });

    expect(started).toEqual([0, 1]);

    deferreds[1]?.reject(new Error("boom-1"));
    await expect(run).rejects.toThrow("boom-1");

    deferreds[0]?.resolve("ok-0");
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toEqual([0, 1]);
  });

  it("rejects non-positive or non-integer concurrency bounds with RangeError", async () => {
    for (const bad of [0, -1, -100, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        mapBoundedConcurrency([1], bad, async (n) => n),
      ).rejects.toThrow(RangeError);
    }
  });
});
