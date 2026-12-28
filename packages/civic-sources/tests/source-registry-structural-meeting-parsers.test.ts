import { describe, it, expect } from "vitest";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
  assertStructuralMeetingParsers,
  listFlatMeetingParserViolations,
} from "../src/source-registry/types/structural-parsers.js";
import { SOURCE_REGISTRY } from "../src/source-registry/index.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { RegisteredBody } from "../src/source-registry/types/body.js";
import type { RegisteredMeetingSource } from "../src/source-registry/types/flood-control.js";

function makeMeetingSource(sourceType: SourceType): RegisteredMeetingSource {
  return {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: `testville-council-${sourceType}`,
    sourceType,
    sourceConfig: {},
    pollIntervalMinutes: 1440,
    actions: [
      {
        type: "ingest_meeting",
        config: { bodySlug: "council", jurisdiction: "testville" },
      },
    ],
    bodyName: "Testville City Council",
    platform: MeetingPlatform.Granicus,
    viewId: 68,
    bodyType: "council",
  };
}

function bodyWithMeetingSourceTypes(
  sourceTypes: readonly SourceType[],
): RegisteredBody {
  return {
    jurisdiction: "testville",
    body: "council",
    notes: "test fixture",
    ingestionTier: "full",
    categories: [{ docType: "minutes", description: "Testville minutes" }],
    meetingSources: sourceTypes.map(makeMeetingSource),
  };
}

describe("structural-meeting-parser invariant — fleet gate", () => {
  it("every registered meeting source uses a structural parser", () => {
    const violations = SOURCE_REGISTRY.flatMap((body) =>
      listFlatMeetingParserViolations(body),
    );
    expect(violations).toEqual([]);
  });

  it("covers a non-trivial number of meeting bindings", () => {

    const bound = SOURCE_REGISTRY.flatMap(
      (body) => body.meetingSources ?? [],
    );
    expect(bound.length).toBeGreaterThanOrEqual(40);
    for (const source of bound) {
      expect(source.sourceType.endsWith("_structural")).toBe(true);
    }
  });
});

describe("listFlatMeetingParserViolations", () => {
  it("returns no violations for a structural binding", () => {
    expect(
      listFlatMeetingParserViolations(
        bodyWithMeetingSourceTypes([SourceType.GranicusStructural]),
      ),
    ).toEqual([]);
  });

  it("returns no violations for a body with no meeting sources", () => {
    const documentsOnly: RegisteredBody = {
      jurisdiction: "testville",
      body: "finance",
      notes: "test fixture",
      ingestionTier: "full",
      categories: [{ docType: "acfr", description: "Testville ACFR" }],
    };
    expect(listFlatMeetingParserViolations(documentsOnly)).toEqual([]);
  });

  it("names the body and the offending flat parser key", () => {
    const violations = listFlatMeetingParserViolations(
      bodyWithMeetingSourceTypes([SourceType.YoutubeChannel]),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("testville.council");
    expect(violations[0]).toContain("youtube_channel");
    expect(violations[0]).toContain("structural parser");
  });

  it("reports every flat binding when a body mixes parsers", () => {
    const violations = listFlatMeetingParserViolations(
      bodyWithMeetingSourceTypes([
        SourceType.GranicusStructural,
        SourceType.OnbaseObpa,
        SourceType.YoutubeChannel,
      ]),
    );
    expect(violations).toHaveLength(2);
    expect(violations.join("\n")).toContain("onbase_obpa");
    expect(violations.join("\n")).toContain("youtube_channel");
  });
});

describe("assertStructuralMeetingParsers", () => {
  it("does not throw for a structural binding", () => {
    const body = bodyWithMeetingSourceTypes([SourceType.ProvoxStructural]);
    expect(listFlatMeetingParserViolations(body)).toEqual([]);
    assertStructuralMeetingParsers(body);
  });

  it("throws naming the rule and the offending key", () => {
    expect(() =>
      assertStructuralMeetingParsers(
        bodyWithMeetingSourceTypes([SourceType.YoutubeChannel]),
      ),
    ).toThrow(/assertStructuralMeetingParsers.*youtube_channel/s);
  });
});
