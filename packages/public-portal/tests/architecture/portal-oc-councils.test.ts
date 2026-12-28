import { expect, it } from "vitest";
import { SOURCE_REGISTRY, scorecardJurisdictions } from "@councilalerts/civic-sources";
import { isPublicPortalCategory } from "../../src/index.js";
import { PUBLIC_PORTAL_JURISDICTIONS } from "@councilalerts/shared";

it("publishes every one of the 34 registered Orange County councils", () => {
  const cities = scorecardJurisdictions(SOURCE_REGISTRY);
  expect(cities).toHaveLength(34);
  expect(cities.filter((city) => !PUBLIC_PORTAL_JURISDICTIONS.includes(city))).toStrictEqual([]);
  expect(cities.filter((city) => !isPublicPortalCategory(`${city}.council.agenda`))).toStrictEqual([]);
});
