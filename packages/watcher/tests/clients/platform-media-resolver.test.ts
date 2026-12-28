import { describe, expect, it } from "vitest";

import { MeetingPlatform, createRealHttpClient } from "@councilalerts/shared";
import {
  getMediaResolverFactory,
  isTranscribablePlatform,
  MEDIA_RESOLVER_FACTORIES,
  TRANSCRIBABLE_PLATFORMS,
} from "../../src/clients/platform-media-resolver.js";

describe("TRANSCRIBABLE_PLATFORMS", () => {
  it("is a frozen readonly list", () => {
    expect(Object.isFrozen(TRANSCRIBABLE_PLATFORMS)).toBe(true);
  });

  it("contains exactly granicus and escribe", () => {

    expect([...TRANSCRIBABLE_PLATFORMS]).toEqual([
      "granicus",
      "escribe",
    ]);
  });

  it("every entry is a recognised MeetingPlatform slug", () => {

    for (const slug of TRANSCRIBABLE_PLATFORMS) {
      expect(Object.values(MeetingPlatform)).toContain(slug);
    }
  });
});

describe("MEDIA_RESOLVER_FACTORIES", () => {
  it("is a frozen Record keyed by TranscribablePlatform", () => {
    expect(Object.isFrozen(MEDIA_RESOLVER_FACTORIES)).toBe(true);
  });

  it("has exactly the keys in TRANSCRIBABLE_PLATFORMS", () => {

    expect(
      Object.keys(MEDIA_RESOLVER_FACTORIES).sort(),
    ).toEqual([...TRANSCRIBABLE_PLATFORMS].sort());
  });

  it("each factory invocation succeeds and returns a resolver with the matching discriminants", () => {

    const httpClient = createRealHttpClient({ middleware: [] });
    for (const slug of TRANSCRIBABLE_PLATFORMS) {
      const factory = MEDIA_RESOLVER_FACTORIES[slug];
      const resolver = factory(
        httpClient,
        `https://${slug}.example.com`,
        "test-city",
      );
      expect(resolver.platform).toBe(slug);
      expect(resolver.city).toBe("test-city");

      expect(Object.keys(resolver).sort()).toEqual(
        ["city", "platform", "resolveMediaUrl"],
      );
    }
  });
});

describe("isTranscribablePlatform", () => {
  it("returns true for every TRANSCRIBABLE_PLATFORMS entry", () => {
    for (const slug of TRANSCRIBABLE_PLATFORMS) {
      expect(isTranscribablePlatform(slug)).toBe(true);
    }
  });

  it("returns false for a MeetingPlatform outside the transcribable subset", () => {
    expect(isTranscribablePlatform(MeetingPlatform.Onbase)).toBe(false);
    expect(isTranscribablePlatform(MeetingPlatform.ProvoxIcompass)).toBe(false);
    expect(isTranscribablePlatform(MeetingPlatform.Simbli)).toBe(false);
    expect(isTranscribablePlatform(MeetingPlatform.SquarespaceMeeting)).toBe(false);
  });
});

describe("getMediaResolverFactory", () => {
  it("returns the registered factory for a transcribable platform", () => {
    const factory = getMediaResolverFactory(MeetingPlatform.Granicus);
    expect(factory).toBe(MEDIA_RESOLVER_FACTORIES.granicus);
  });

  it("throws with a descriptive error for a non-transcribable platform", () => {
    expect(() => getMediaResolverFactory(MeetingPlatform.Onbase)).toThrow(
      /No media resolver registered for platform "onbase"/,
    );
  });

  it("error message names the canonical transcribable set so triage is unambiguous", () => {
    expect(() => getMediaResolverFactory(MeetingPlatform.ProvoxIcompass)).toThrow(
      /transcribable platforms are: granicus, escribe/,
    );
  });
});
