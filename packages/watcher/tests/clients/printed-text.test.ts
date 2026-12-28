import { describe, expect, it } from "vitest";

import { cappedTitle, collapseWhitespace, TITLE_MAX_LENGTH } from "../../src/clients/printed-text.js";

describe("collapseWhitespace", () => {
  it("makes one space of line ends, tabs and no-break spaces, and trims", () => {
    expect(collapseWhitespace("\u00a0 Call\r\n\tto\u00a0\u00a0Order \n")).toBe("Call to Order");
  });

  it("leaves nothing of white space alone", () => {
    expect(collapseWhitespace(" \n\t\u00a0")).toBe("");
  });
});

describe("cappedTitle", () => {
  it("cuts at 500 characters and leaves a title of just that length", () => {
    expect(TITLE_MAX_LENGTH).toBe(500);
    const whole = "T".repeat(500);
    expect([cappedTitle("Roll Call"), cappedTitle(whole), cappedTitle(`${whole}X`)]).toEqual(["Roll Call", whole, whole]);
  });
});
