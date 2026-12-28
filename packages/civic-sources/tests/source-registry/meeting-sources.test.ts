import { describe, it, expect } from "vitest";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";
import {
  MEETING_RECENCY_ALERT_DAYS_DEFAULT,
  resolveMeetingRecencyAlertDays,
  type RegisteredMeetingSource,
} from "../../src/source-registry/types/flood-control.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import {
  assertMeetingSourcesConsistent,
  getPrimaryMeetingSource,
} from "../../src/source-registry/types/meeting-sources.js";
import { type RegisteredBody } from "../../src/source-registry/types/body.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";

function makeMeetingSource(
  overrides: Partial<RegisteredMeetingSource>,
): RegisteredMeetingSource {
  const base: RegisteredMeetingSource = {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: "testville-council-structural",
    sourceType: SourceType.GranicusStructural,
    sourceConfig: { granicusSubdomain: "testville", viewId: "68" },
    pollIntervalMinutes: 1440,
    actions: [],
    bodyName: "Testville City Council",
    platform: MeetingPlatform.Granicus,
    viewId: 68,
    bodyType: "council",
  };
  return { ...base, ...overrides };
}

describe("getPrimaryMeetingSource", () => {
  it("returns the first entry of meetingSources", () => {
    const primary = makeMeetingSource({ watcherName: "wn-1" });
    const secondary = makeMeetingSource({
      watcherName: "wn-2",
      platform: MeetingPlatform.Onbase,
      viewId: null,
    });
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [primary, secondary],
    };
    expect(getPrimaryMeetingSource(body)).toBe(primary);
  });

  it("returns undefined when meetingSources is absent", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
    };
    expect(getPrimaryMeetingSource(body)).toBeUndefined();
  });

  it("returns undefined when meetingSources is an empty array", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [],
    };
    expect(getPrimaryMeetingSource(body)).toBeUndefined();
  });
});

describe("assertMeetingSourcesConsistent", () => {
  it("returns silently when meetingSources is absent (no platforms declared)", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
    };
    assertMeetingSourcesConsistent(body);
  });

  it("returns silently when meetingSources is empty", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [],
    };
    assertMeetingSourcesConsistent(body);
  });

  it("returns silently when only one entry is declared", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [makeMeetingSource({})],
    };
    assertMeetingSourcesConsistent(body);
  });

  it("returns silently when every entry agrees on bodyName + bodyType", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [
        makeMeetingSource({
          watcherName: "wn-1",
          platform: MeetingPlatform.Granicus,
          viewId: 68,
        }),

        makeMeetingSource({
          watcherName: "wn-2",
          platform: MeetingPlatform.Onbase,
          viewId: null,
        }),
      ],
    };
    assertMeetingSourcesConsistent(body);
  });

  it("throws when a secondary entry's bodyName disagrees with the primary's", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [
        makeMeetingSource({ bodyName: "Testville City Council" }),
        makeMeetingSource({ bodyName: "Testville Council Sessions" }),
      ],
    };
    expect(() => assertMeetingSourcesConsistent(body)).toThrow(
      /meetingSources\[1\]\.bodyName=.* disagrees with meetingSources\[0\]\.bodyName=/,
    );
  });

  it("throws when a secondary entry's bodyType disagrees with the primary's", () => {
    const body: RegisteredBody = {
      jurisdiction: "testville",
      body: "council",
      notes: "",
      ingestionTier: "full",
      categories: [],
      meetingSources: [
        makeMeetingSource({ bodyType: "council" }),
        makeMeetingSource({ bodyType: "commission" }),
      ],
    };
    expect(() => assertMeetingSourcesConsistent(body)).toThrow(
      /meetingSources\[1\]\.bodyType=.* disagrees with meetingSources\[0\]\.bodyType=/,
    );
  });
});

describe("resolveMeetingRecencyAlertDays", () => {
  it("resolves an omitted declaration to the 90-day workspace default", () => {
    expect(resolveMeetingRecencyAlertDays(makeMeetingSource({}))).toBe(
      MEETING_RECENCY_ALERT_DAYS_DEFAULT,
    );
    expect(MEETING_RECENCY_ALERT_DAYS_DEFAULT).toBe(90);
  });

  it("passes an explicit number through (unusual-cadence tuning)", () => {
    expect(
      resolveMeetingRecencyAlertDays(
        makeMeetingSource({ meetingRecencyAlertDays: 400 }),
      ),
    ).toBe(400);
  });

  it("passes an explicit null through (dissolved-body exemption)", () => {
    expect(
      resolveMeetingRecencyAlertDays(
        makeMeetingSource({ meetingRecencyAlertDays: null }),
      ),
    ).toBe(null);
  });

  it("no body declares the null exemption in the real registry", () => {
    const exempt: string[] = [];
    for (const body of SOURCE_REGISTRY) {
      const primary = getPrimaryMeetingSource(body);
      if (primary === undefined) continue;
      if (resolveMeetingRecencyAlertDays(primary) === null) {
        exempt.push(`${body.jurisdiction}.${body.body}`);
      }
    }

    expect(exempt).toEqual([]);
  });
});
