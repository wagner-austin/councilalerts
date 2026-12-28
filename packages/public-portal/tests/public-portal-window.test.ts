import { describe, expect, it } from "vitest";

import { SCORECARD_FLOOR_DATE } from "@councilalerts/civic-sources";
import { isWithinPublicPortalWindow } from "../src/public-portal.js";

describe("isWithinPublicPortalWindow", () => {
  it("reads its floor from SCORECARD_FLOOR_DATE (2020-01-01)", () => {
    expect(SCORECARD_FLOOR_DATE).toBe("2020-01-01");
  });

  it.each(["2020-01-01", "2020-01-02", "2026-10-03"])("serves a document dated %s", (date) => {
    expect(isWithinPublicPortalWindow(date)).toBe(true);
  });

  it.each(["2019-12-31", "1998-07-28", "1971-12-28"])("withholds a document dated %s", (date) => {
    expect(isWithinPublicPortalWindow(date)).toBe(false);
  });

  it("withholds an undated document, which cannot show it is on or after the floor", () => {
    expect(isWithinPublicPortalWindow(null)).toBe(false);
  });
});
