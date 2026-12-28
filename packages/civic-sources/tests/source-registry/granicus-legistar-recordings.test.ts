import { describe, expect, it } from "vitest";

import { granicusStructuralSource } from "../../src/source-registry/builders/index.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";

const ARGS = {
  jurisdiction: "fullerton",
  granicusSubdomain: "fullerton",
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  viewId: 2,
  pollIntervalMinutes: 240,
} as const;

describe("granicusStructuralSource's legistarRecordings", () => {
  it("writes the Legistar client and bodies into the source config", () => {
    const source = granicusStructuralSource({
      ...ARGS,
      legistarRecordings: { legistarClient: "fullerton", legistarBodyIds: [138, 231] },
    });
    expect(source.sourceConfig["legistarClient"]).toBe("fullerton");
    expect(source.sourceConfig["legistarBodyIds"]).toEqual([138, 231]);
  });

  it("writes neither key when the view's clips are its meetings", () => {
    const source = granicusStructuralSource(ARGS);
    expect("legistarClient" in source.sourceConfig).toBe(false);
    expect("legistarBodyIds" in source.sourceConfig).toBe(false);
  });
});

describe("the Legistar councils whose recordings are a Granicus view", () => {
  it("name the client and bodies of their own Legistar source, Fullerton, Huntington Beach and San Clemente alone", () => {
    const named = SOURCE_REGISTRY.flatMap((body) =>
      [...(body.meetingSources ?? [])].flatMap((source) => {
        if (source.sourceConfig["legistarClient"] === undefined || String(source.platform) !== "granicus") return [];
        const legistar = (body.meetingSources ?? []).find((other) => String(other.platform) === "legistar");
        return [
          {
            jurisdiction: body.jurisdiction,
            client: source.sourceConfig["legistarClient"],
            bodies: source.sourceConfig["legistarBodyIds"],
            legistarClient: legistar?.sourceConfig["legistarClient"],
            legistarBodies: legistar?.sourceConfig["legistarBodyIds"],
          },
        ];
      }),
    );
    expect(named).toEqual([
      {
        jurisdiction: "fullerton",
        client: "fullerton",
        bodies: [138],
        legistarClient: "fullerton",
        legistarBodies: [138],
      },
      {
        jurisdiction: "huntington-beach",
        client: "huntingtonbeach",
        bodies: [138, 231],
        legistarClient: "huntingtonbeach",
        legistarBodies: [138, 231],
      },
      {
        jurisdiction: "san-clemente",
        client: "san-clemente",
        bodies: [138],
        legistarClient: "san-clemente",
        legistarBodies: [138],
      },
    ]);
  });
});
