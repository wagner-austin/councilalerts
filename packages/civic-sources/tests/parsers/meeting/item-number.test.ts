import { describe, expect, it } from "vitest";

import { normaliseNumber } from "../../../src/parsers/meeting/item-number.js";

describe("normaliseNumber", () => {
  it("compares numbers without case, a trailing dot or leading zeros", () => {
    expect(["09B", "9b.", "11.", ""].map(normaliseNumber)).toEqual(["9b", "9b", "11", ""]);
  });
});
