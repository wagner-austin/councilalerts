import { describe, expect, it } from "vitest";

import { pageSpanSuffix, requirePageSpan } from "../../../src/parsers/meeting-types/page-span.js";

describe("requirePageSpan", () => {
  it("builds a frozen span of whole pages in order, one page included", () => {
    const span = requirePageSpan(9, 11, "report");
    expect(span).toEqual({ first: 9, last: 11 });
    expect(Object.isFrozen(span)).toBe(true);
    expect(requirePageSpan(1, 1, "report")).toEqual({ first: 1, last: 1 });
  });

  it("refuses a fractional page, a page before 1 and a last page before the first, naming the field", () => {
    expect(() => requirePageSpan(1.5, 2, "report")).toThrow("report must span whole pages, got 1.5 to 2");
    expect(() => requirePageSpan(1, Number.NaN, "report")).toThrow("report must span whole pages, got 1 to NaN");
    expect(() => requirePageSpan(0, 2, "report")).toThrow("report must start at page 1 or later, got 0");
    expect(() => requirePageSpan(3, 2, "report")).toThrow("report must end at or after its first page, got 3 to 2");
  });
});

describe("pageSpanSuffix", () => {
  it("adds nothing for the whole file and #pages=first-last for a span, as the extractor spells it", () => {
    expect(pageSpanSuffix(null)).toBe("");
    expect(pageSpanSuffix({ first: 9, last: 11 })).toBe("#pages=9-11");
    expect(pageSpanSuffix({ first: 4, last: 4 })).toBe("#pages=4-4");
  });
});
