/** The operator's all-city scope must not silently regress after publication. */
import { expect, it } from "vitest";
import { isPublicPortalCategory, PUBLISHED_BODIES } from "../../src/index.js";
import { PUBLIC_PORTAL_JURISDICTIONS } from "@councilalerts/shared";

it("publishes every one of the 34 Orange County councils", () => {
  const cities = PUBLISHED_BODIES.map((body) => body.slice(0, body.indexOf("."))).sort();
  expect(cities).toHaveLength(34);
  expect([...PUBLIC_PORTAL_JURISDICTIONS].sort()).toStrictEqual(cities);
  expect(cities.filter((city) => !isPublicPortalCategory(`${city}.council.agenda`))).toStrictEqual([]);
});
