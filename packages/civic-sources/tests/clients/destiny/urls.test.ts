import { describe, expect, it } from "vitest";

import { buildDestinyBase, buildDestinyListingUrl } from "../../../src/clients/destiny/urls.js";

describe("buildDestinyBase", () => {
  it("is the one host every agency publishes on", () => {
    expect(buildDestinyBase()).toBe("https://public.destinyhosted.com");
  });
});

describe("buildDestinyListingUrl", () => {
  it("lists one month of one meeting type", () => {
    expect(buildDestinyListingUrl(buildDestinyBase(), "29773", "CCREG", { year: 2026, month: 9 })).toBe(
      "https://public.destinyhosted.com/agenda_publish.cfm?id=29773&mt=CCREG&get_month=9&get_year=2026",
    );
  });

  it("lists the current month when no period is named", () => {
    expect(buildDestinyListingUrl("http://127.0.0.1:9", "29773", "CCREG", null)).toBe(
      "http://127.0.0.1:9/agenda_publish.cfm?id=29773&mt=CCREG",
    );
  });
});
