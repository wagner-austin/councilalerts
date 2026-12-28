import { describe, expect, it } from "vitest";
import { BODY_LABELS, JURISDICTION_LABELS } from "@councilalerts/shared";
import { SOURCE_REGISTRY } from "../src/source-registry/index.js";

describe("the category label maps against the source registry", () => {
  it("has a JURISDICTION_LABELS entry for every jurisdiction in SOURCE_REGISTRY", () => {

    const registryJurisdictions = new Set<string>();
    for (const body of SOURCE_REGISTRY) {
      registryJurisdictions.add(body.jurisdiction);
    }
    const missing: string[] = [];
    for (const jurisdiction of registryJurisdictions) {
      if (!Object.prototype.hasOwnProperty.call(
        JURISDICTION_LABELS,
        jurisdiction,
      )) {
        missing.push(jurisdiction);
      }
    }
    expect(registryJurisdictions.size).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it("has no BODY_LABELS entry that SOURCE_REGISTRY does not define", () => {

    const registryBodies = new Set<string>();
    for (const body of SOURCE_REGISTRY) {
      registryBodies.add(body.body);
    }
    const orphaned = Object.keys(BODY_LABELS).filter(
      (slug) => !registryBodies.has(slug),
    );
    expect(orphaned).toEqual([]);
  });
});
