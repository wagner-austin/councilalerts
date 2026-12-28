import { describe, expect, it } from "vitest";
import {
  JURISDICTION_TIME_ZONES,
  MeetingPlatform,
  requireJurisdictionTimeZone,
  trySync,
  type JurisdictionTimeZone,
  SourceType,
} from "@councilalerts/shared";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import { type RegisteredBody } from "../../src/source-registry/types/body.js";

function findMeetingJurisdictionTimeZoneFaults(
  registry: readonly RegisteredBody[],
  zones: readonly JurisdictionTimeZone[],
): readonly string[] {
  const meetingJurisdictions = new Set<string>();
  for (const body of registry) {
    if ((body.meetingSources?.length ?? 0) > 0) {
      meetingJurisdictions.add(body.jurisdiction);
    }
  }
  const faults: string[] = [];
  for (const jurisdiction of [...meetingJurisdictions].sort()) {
    const resolved = trySync(() =>
      requireJurisdictionTimeZone(jurisdiction, zones),
    );
    if (!resolved.ok) {
      faults.push(`${jurisdiction}: ${resolved.error}`);
    }
  }
  return faults;
}

function makeSyntheticMeetingBody(jurisdiction: string): RegisteredBody {
  return {
    jurisdiction,
    body: "board",
    ingestionTier: "schedule",
    notes: "Synthetic meeting-holding agency for time-zone coverage test.",
    categories: [],
    meetingSources: [
      {
        tenantId: "00000000-0000-0000-0000-000000000001",
        watcherName: `${jurisdiction}-board-legistar`,
        sourceType: SourceType.LegistarStructural,
        sourceConfig: { client: jurisdiction, body_id: 1 },
        pollIntervalMinutes: 60,
        actions: [{ type: "ingest_meeting", config: {} }],
        bodyName: "Synthetic Board",
        platform: MeetingPlatform.Legistar,
        viewId: null,
        bodyType: "board",
      },
    ],
  };
}

describe("JURISDICTION_TIME_ZONES coverage against SOURCE_REGISTRY", () => {
  it("declares a valid IANA time zone for every jurisdiction owning a meeting body (published or withheld)", () => {
    const meetingJurisdictions = new Set(
      SOURCE_REGISTRY.filter(
        (body) => (body.meetingSources?.length ?? 0) > 0,
      ).map((body) => body.jurisdiction),
    );
    expect(meetingJurisdictions.size).toBeGreaterThan(0);
    expect(
      findMeetingJurisdictionTimeZoneFaults(
        SOURCE_REGISTRY,
        JURISDICTION_TIME_ZONES,
      ),
    ).toEqual([]);
  });

  it("fails loudly when a synthetic meeting-holding registry body has no zone or an invalid zone, while ignoring doc-only jurisdictions", () => {
    const missingZoneBody = makeSyntheticMeetingBody("synthetic-unlisted-agency");
    const missingFaults = findMeetingJurisdictionTimeZoneFaults(
      [...SOURCE_REGISTRY, missingZoneBody],
      JURISDICTION_TIME_ZONES,
    );
    expect(missingFaults).toHaveLength(1);
    expect(missingFaults[0]).toContain("synthetic-unlisted-agency");

    const invalidZoneFaults = findMeetingJurisdictionTimeZoneFaults(
      [missingZoneBody],
      [{ jurisdiction: "synthetic-unlisted-agency", timeZone: "Not/A_Zone" }],
    );
    expect(invalidZoneFaults).toHaveLength(1);
    expect(invalidZoneFaults[0]).toContain("synthetic-unlisted-agency");

    const docOnlyBody: RegisteredBody = {
      jurisdiction: "synthetic-docs-only",
      body: "archive",
      ingestionTier: "full",
      notes: "Synthetic document-only body without meetingSources.",
      categories: [],
    };
    expect(
      findMeetingJurisdictionTimeZoneFaults(
        [...SOURCE_REGISTRY, docOnlyBody],
        JURISDICTION_TIME_ZONES,
      ),
    ).toEqual([]);
  });
});
