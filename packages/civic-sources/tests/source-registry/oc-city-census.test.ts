import { describe, expect, it } from "vitest";

import { OC_CITY_JURISDICTIONS } from "../../src/source-registry/oc-city-councils/cities.js";
import { OC_CITY_COUNCIL_BODIES } from "../../src/source-registry/oc-city-councils.js";
import { getPrimaryMeetingSource } from "../../src/source-registry/types/meeting-sources.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";

describe("the Orange County city census", () => {
  it("names 34 cities, each once", () => {
    expect([OC_CITY_JURISDICTIONS.length, new Set(OC_CITY_JURISDICTIONS).size]).toEqual([34, 34]);
  });

  it("registers every city's council with a meeting source", () => {
    const missing = OC_CITY_JURISDICTIONS.filter((jurisdiction) => {
      const council = SOURCE_REGISTRY.find((b) => b.jurisdiction === jurisdiction && b.body === "council");
      return council === undefined || getPrimaryMeetingSource(council) === undefined;
    });
    expect(missing).toEqual([]);
  });

  it("registers no Orange County city council outside the census", () => {
    const registered = OC_CITY_COUNCIL_BODIES.map((b) => b.jurisdiction);
    expect(registered.filter((j) => !OC_CITY_JURISDICTIONS.includes(j))).toEqual([]);

    expect(OC_CITY_JURISDICTIONS.filter((j) => !registered.includes(j))).toEqual(["gardengrove", "irvine"]);
  });
});
