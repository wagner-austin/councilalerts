const TWO_POW_32 = 4_294_967_296;

export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  uint32(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(this.state ^ (this.state >>> 15), this.state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return (mixed ^ (mixed >>> 14)) >>> 0;
  }

  next(): number {
    return this.uint32() / TWO_POW_32;
  }

  int(low: number, high: number): number {
    if (!Number.isInteger(low) || !Number.isInteger(high) || high < low) {
      throw new RangeError(
        `SEEDED_RANDOM_RANGE_INVALID: int needs integer bounds with low <= high, got [${String(low)}, ${String(high)}]`,
      );
    }
    return low + Math.floor(this.next() * (high - low + 1));
  }

  pick<T>(values: readonly T[]): T {
    if (values.length === 0) {
      throw new RangeError("SEEDED_RANDOM_PICK_EMPTY: pick needs at least one value");
    }
    const index = this.int(0, values.length - 1);
    const value = values[index];
    if (value === undefined) {
      throw new RangeError(`SEEDED_RANDOM_PICK_HOLE: index ${String(index)} of ${String(values.length)} holds undefined`);
    }
    return value;
  }
}
