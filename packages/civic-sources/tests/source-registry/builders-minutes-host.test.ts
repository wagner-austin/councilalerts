import { describe, expect, it } from "vitest";

import { MinutesOwner } from "../../src/source-registry/types/minutes-host.js";
import { minutesHostSourceConfig } from "../../src/source-registry/builders/index.js";

const PORTAL = { baseUrl: "https://portal.laserfiche.com/Portal", repo: "r-d37070b7", documentFolderIds: [180871] } as const;

describe("minutesHostSourceConfig", () => {
  it("declares no keys for a body with no host", () => {
    expect(minutesHostSourceConfig(undefined)).toEqual({});
  });

  it("declares a portal the listing's links win over with no owner key", () => {
    const keys = minutesHostSourceConfig(PORTAL);
    expect(keys).toEqual({
      minutesHost: "laserfiche-portal",
      laserficheBaseUrl: "https://portal.laserfiche.com/Portal",
      laserficheRepo: "r-d37070b7",
      laserficheDocumentFolderIds: [180871],
    });

    expect("minutesOwner" in keys).toBe(false);
  });

  it("declares a portal that owns the minutes by minutesOwner", () => {
    const keys = minutesHostSourceConfig({ ...PORTAL, owner: MinutesOwner.Host });
    expect(keys).toEqual({
      minutesHost: "laserfiche-portal",
      laserficheBaseUrl: "https://portal.laserfiche.com/Portal",
      laserficheRepo: "r-d37070b7",
      laserficheDocumentFolderIds: [180871],
      minutesOwner: "host",
    });
  });
});
