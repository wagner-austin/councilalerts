/** The published scope is pinned to the 34 Orange County city councils and council body alone. */
import { describe, expect, it } from "vitest";
import {
  PUBLIC_PORTAL_CATEGORY_SLUGS,
  PUBLISHED_BODIES,
  isPublicPortalCategory,
  isServablePortalCategory,
} from "../../src/index.js";
import { PUBLIC_PORTAL_JURISDICTIONS } from "@councilalerts/shared";

const EXPECTED_34_OC_CITIES: readonly string[] = [
  "aliso-viejo",
  "anaheim",
  "brea",
  "buena-park",
  "city-of-orange",
  "costa-mesa",
  "cypress",
  "dana-point",
  "fountain-valley",
  "fullerton",
  "gardengrove",
  "huntington-beach",
  "irvine",
  "la-habra",
  "la-palma",
  "laguna-beach",
  "laguna-hills",
  "laguna-niguel",
  "laguna-woods",
  "lake-forest",
  "los-alamitos",
  "mission-viejo",
  "newport-beach",
  "placentia",
  "rancho-santa-margarita",
  "san-clemente",
  "san-juan-capistrano",
  "santa-ana",
  "seal-beach",
  "stanton",
  "tustin",
  "villa-park",
  "westminster",
  "yorba-linda",
];

describe("published Orange County council scope", () => {
  it("publishes exactly the 34 Orange County cities", () => {
    expect([...PUBLIC_PORTAL_JURISDICTIONS].sort()).toStrictEqual(EXPECTED_34_OC_CITIES);
    const bodyJurisdictions = PUBLISHED_BODIES.map((body) => body.slice(0, body.indexOf("."))).sort();
    expect(bodyJurisdictions).toStrictEqual(EXPECTED_34_OC_CITIES);
    expect(
      EXPECTED_34_OC_CITIES.filter((city) => !isPublicPortalCategory(`${city}.council.agenda`)),
    ).toStrictEqual([]);
  });

  it("publishes only the council body across every published body and category", () => {
    expect(PUBLISHED_BODIES.every((entry) => entry.endsWith(".council"))).toBe(true);
    expect(
      PUBLIC_PORTAL_CATEGORY_SLUGS.every((slug) => slug.split(".")[1] === "council"),
    ).toBe(true);
  });

  it("refuses unknown agencies and non-council bodies", () => {
    const refused = [
      "ochft.board.agenda",
      "ocmvcd.board.agenda",
      "irvine.great-park.agenda",
      "irvine.planning-commission.agenda",
      "unknown-city.council.agenda",
      "unknown-agency.board.minutes",
    ];
    expect(refused.filter((slug) => isPublicPortalCategory(slug))).toStrictEqual([]);
    expect(refused.filter((slug) => isServablePortalCategory(slug))).toStrictEqual([]);
  });
});
