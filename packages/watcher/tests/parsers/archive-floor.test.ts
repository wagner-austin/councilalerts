import { describe, expect, it } from "vitest";
import { isBeforeArchiveFloor } from "../../src/parsers/archive-floor.js";

describe("isBeforeArchiveFloor", () => {
  it.each([
    ["2019-12-31", "2020-01-01", true],
    ["2020-01-01", "2020-01-01", false],
    ["2020-01-02", "2020-01-01", false],
    ["1972-05-01", null, false],
  ])("reads %s against %s as %s", (date, floor, before) => {
    expect(isBeforeArchiveFloor(date, floor)).toBe(before);
  });
});
