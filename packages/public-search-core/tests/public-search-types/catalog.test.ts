import { describe, expect, it } from "vitest";
import { earlierDate, laterDate } from "../../src/index.js";

describe("laterDate", () => {
  it("returns the other date when one side is null", () => {
    expect(laterDate(null, "2026-01-01")).toBe("2026-01-01");
    expect(laterDate("2026-01-01", null)).toBe("2026-01-01");
  });

  it("returns null when both sides are null", () => {
    expect(laterDate(null, null)).toBeNull();
  });

  it("returns the later of two dates", () => {
    expect(laterDate("2026-01-01", "2026-09-22")).toBe("2026-09-22");
    expect(laterDate("2026-09-22", "2026-01-01")).toBe("2026-09-22");
  });
});

describe("earlierDate", () => {
  it("returns the other date when one side is null, and null when both are", () => {
    expect(earlierDate(null, "2026-01-01")).toBe("2026-01-01");
    expect(earlierDate("2026-01-01", null)).toBe("2026-01-01");
    expect(earlierDate(null, null)).toBeNull();
  });

  it("returns the earlier of two dates", () => {
    expect(earlierDate("2026-01-01", "2026-09-22")).toBe("2026-01-01");
    expect(earlierDate("2026-09-22", "2026-01-01")).toBe("2026-01-01");
  });
});
