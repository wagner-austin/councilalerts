import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CategorySlug,
  JURISDICTION_LABELS,
  JURISDICTION_TIME_ZONES,
  PUBLISHED_JURISDICTIONS,
} from "@councilalerts/shared";
import { PUBLISHED_BODIES } from "@councilalerts/public-portal";
import { SOURCE_REGISTRY } from "../src/source-registry/index.js";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("CONTRIBUTING.md city registration checklist", () => {
  it("names real repository files that exist on disk", () => {
    const doc = readFileSync(resolve(REPO_ROOT, "CONTRIBUTING.md"), "utf8");
    const requiredPaths = [
      "packages/shared/src/public-portal-jurisdictions.ts",
      "packages/shared/src/category-labels.ts",
      "packages/shared/src/jurisdiction-time-zones.ts",
      "packages/shared/src/document-category-slug.ts",
      "packages/public-portal/src/public-portal-bodies.ts",
      "packages/civic-sources/src/source-registry/index.ts",
    ];
    for (const rel of requiredPaths) {
      expect(doc).toContain(rel);
      expect(existsSync(resolve(REPO_ROOT, rel))).toBe(true);
    }
  });

  it("keeps all 34 Orange County city councils synchronized across all six registration points", () => {
    const jurisdictions = new Set(SOURCE_REGISTRY.map((b) => b.jurisdiction));
    expect(jurisdictions.size).toBe(34);
    const publishedJurisdictions = new Set(PUBLISHED_JURISDICTIONS.map((j) => j.jurisdiction));
    const timeZoneJurisdictions = new Set(JURISDICTION_TIME_ZONES.map((z) => z.jurisdiction));
    const categoryValues = new Set<string>(Object.values(CategorySlug));
    const publishedBodies = new Set<string>(PUBLISHED_BODIES);

    for (const slug of jurisdictions) {
      expect(publishedJurisdictions.has(slug)).toBe(true);
      expect(JURISDICTION_LABELS[slug]).toBeTruthy();
      expect(timeZoneJurisdictions.has(slug)).toBe(true);
      expect(categoryValues.has(`${slug}.council.agenda`)).toBe(true);
      expect(publishedBodies.has(`${slug}.council`)).toBe(true);
    }
  });
});
