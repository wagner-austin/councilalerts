import { describe, it, expect } from "vitest";
import { SOURCE_REGISTRY } from "../src/source-registry/index.js";
import { type RegisteredBody } from "../src/source-registry/types/body.js";
import { CategorySlug } from "@councilalerts/shared";

describe("SOURCE_REGISTRY", () => {

  it("contains the 34 Orange County city council pairs", () => {
    const pairs = SOURCE_REGISTRY.map(
      (b) => `${b.jurisdiction}.${b.body}`,
    ).sort();
    expect(pairs).toEqual([
      "aliso-viejo.council",
      "anaheim.council",
      "brea.council",
      "buena-park.council",
      "city-of-orange.council",
      "costa-mesa.council",
      "cypress.council",
      "dana-point.council",
      "fountain-valley.council",
      "fullerton.council",
      "gardengrove.council",
      "huntington-beach.council",
      "irvine.council",
      "la-habra.council",
      "la-palma.council",
      "laguna-beach.council",
      "laguna-hills.council",
      "laguna-niguel.council",
      "laguna-woods.council",
      "lake-forest.council",
      "los-alamitos.council",
      "mission-viejo.council",
      "newport-beach.council",
      "placentia.council",
      "rancho-santa-margarita.council",
      "san-clemente.council",
      "san-juan-capistrano.council",
      "santa-ana.council",
      "seal-beach.council",
      "stanton.council",
      "tustin.council",
      "villa-park.council",
      "westminster.council",
      "yorba-linda.council",
    ]);
  });

  it("every body's categories are unique by docType", () => {

    for (const body of SOURCE_REGISTRY) {
      const docTypes = body.categories.map((c) => c.docType);
      expect([...new Set(docTypes)].sort()).toEqual([...docTypes].sort());
    }
  });

  it("declares a category count consistent with its own bodies", () => {
    const total = SOURCE_REGISTRY.reduce(
      (sum, body) => sum + body.categories.length,
      0,
    );

    const registrySlugs = Object.values(CategorySlug).filter((slug) =>
      SOURCE_REGISTRY.some(
        (body) => slug.startsWith(`${body.jurisdiction}.${body.body}.`),
      ),
    );
    expect(total).toBe(registrySlugs.length);
  });

  it("every body has non-empty notes, and every full-tier body has at least one category", () => {
    for (const body of SOURCE_REGISTRY) {
      expect(body.notes.length).toBeGreaterThan(0);
      if (body.ingestionTier === "full") {
        expect(body.categories.length).toBeGreaterThan(0);
      }
    }
  });

  it("every key segment uses only lowercase letters, digits, and dashes", () => {
    for (const body of SOURCE_REGISTRY) {
      expect(body.jurisdiction).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(body.body).toMatch(/^[a-z][a-z0-9-]*$/);
      for (const category of body.categories) {
        expect(category.docType).toMatch(/^[a-z][a-z0-9-]*$/);
        expect(category.description.length).toBeGreaterThan(0);
      }
    }
  });

  it("contains no duplicate (jurisdiction, body) pairs", () => {
    const pairs = SOURCE_REGISTRY.map((b) => `${b.jurisdiction}|${b.body}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("contains no duplicate docTypes within a body", () => {
    for (const body of SOURCE_REGISTRY) {
      const docTypes = body.categories.map((c) => c.docType);
      expect(new Set(docTypes).size).toBe(docTypes.length);
    }
  });

  it("has the readonly RegisteredBody shape with non-empty fields on the first entry", () => {
    const first: RegisteredBody | undefined = SOURCE_REGISTRY[0];
    if (first === undefined) {
      throw new Error(
        "SOURCE_REGISTRY is empty — at least one body is expected",
      );
    }
    expect(first.jurisdiction.length).toBeGreaterThan(0);
    expect(first.body.length).toBeGreaterThan(0);
    expect(first.notes.length).toBeGreaterThan(0);
  });
});

describe("CategorySlug public-body cross-validation", () => {
  it("every slug's (jurisdiction, body) prefix is a body of the registry", () => {
    const slugs = Object.values(CategorySlug);
    const bodies = new Set(SOURCE_REGISTRY.map((entry) => `${entry.jurisdiction}.${entry.body}`));
    expect(slugs).not.toHaveLength(0);
    expect(slugs.filter((slug) => !bodies.has(slug.split(".").slice(0, 2).join(".")))).toEqual([]);
  });
});
