import { describe, it, expect } from "vitest";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../src/source-registry/types/structural-parsers.js";
import { SOURCE_REGISTRY } from "../src/source-registry/index.js";
import {
  assertAttachmentPipeline,
  listAttachmentPipelineViolations,
} from "../src/source-registry/types/attachment-pipeline.js";
import { type RegisteredBody } from "../src/source-registry/types/body.js";
import { type RegisteredMeetingSource } from "../src/source-registry/types/flood-control.js";
import { type RegisteredWatcherAction } from "../src/source-registry/types/shapes.js";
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

const INGEST: RegisteredWatcherAction = {
  type: "ingest_meeting",
  config: { platform: "granicus", jurisdiction: "testville" },
};

const EXTRACT_ATTACHMENTS: RegisteredWatcherAction = {
  type: "extract_pdf",
  config: {
    source: "attachments",
    category: "testville.council.attachment",
  },
};

const LINK: RegisteredWatcherAction = {
  type: "link_meeting_documents",
  config: { bodySlug: "council", jurisdiction: "testville" },
};

const REDRIVE: RegisteredWatcherAction = {
  type: "redrive_stranded_attachments",
  config: {
    bodySlug: "council",
    jurisdiction: "testville",
    maxReopensPerRun: "25",
  },
};

function makeBody(overrides: Partial<RegisteredBody>): RegisteredBody {
  const base: RegisteredBody = {
    jurisdiction: "testville",
    body: "council",
    notes: "test fixture",
    ingestionTier: "full",
    categories: [
      { docType: "attachment", description: "Testville council attachment" },
      { docType: "minutes", description: "Testville council minutes" },
    ],
  };
  return { ...base, ...overrides };
}

describe("SOURCE_REGISTRY attachment-pipeline fleet gate", () => {
  it("every body that ingests meetings and extracts attachments declares the reconciliation pair", () => {
    const violations = SOURCE_REGISTRY.flatMap((body) =>
      listAttachmentPipelineViolations(body),
    );
    expect(violations).toEqual([]);
  });
});

describe("listAttachmentPipelineViolations — scope", () => {
  it("returns no violations for a body without meetingSources (document-only)", () => {
    const body = makeBody({
      categories: [{ docType: "acfr", description: "d" }],
    });
    expect(listAttachmentPipelineViolations(body)).toEqual([]);
  });

  it("returns no violations for meetingSources without ingest_meeting (video-only watchers)", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [
            {
              type: "transcribe_meeting",
              config: { bodySlug: "council", jurisdiction: "testville" },
            },
          ],
        }),
      ],
    });
    expect(listAttachmentPipelineViolations(body)).toEqual([]);
  });

  it("returns no violations when the body has no attachment-category extract arm (minutes-only)", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [
            INGEST,
            {
              type: "extract_pdf",
              config: {
                source: "minutes",
                category: "testville.council.minutes",
              },
            },
          ],
        }),
      ],
    });
    expect(listAttachmentPipelineViolations(body)).toEqual([]);
  });

  it("returns no violations when extract_pdf declares no category field at all", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [INGEST, { type: "extract_pdf", config: {} }],
        }),
      ],
    });
    expect(listAttachmentPipelineViolations(body)).toEqual([]);
  });
});

describe("listAttachmentPipelineViolations — satisfaction", () => {
  it("passes when the reconciliation pair is declared on the ingest source", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [INGEST, EXTRACT_ATTACHMENTS, LINK, REDRIVE],
        }),
      ],
    });
    expect(listAttachmentPipelineViolations(body)).toEqual([]);
  });

  it("REJECTS a redrive on a source with no attachments arm, even when a sibling source has one", () => {

    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          watcherName: "testville-council-structural-onbase",
          platform: MeetingPlatform.Onbase,
          viewId: null,
          actions: [INGEST, EXTRACT_ATTACHMENTS],
        }),
        makeMeetingSource({ actions: [LINK, REDRIVE] }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(
      /declares redrive_stranded_attachments but has no extract_pdf action with source "attachments"/,
    );
  });

  it("passes when the redrive source carries its own attachments arm", () => {

    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          watcherName: "testville-council-structural-onbase",
          platform: MeetingPlatform.Onbase,
          viewId: null,
          actions: [INGEST, EXTRACT_ATTACHMENTS, LINK, REDRIVE],
        }),
        makeMeetingSource({ actions: [INGEST, EXTRACT_ATTACHMENTS] }),
      ],
    });
    expect(listAttachmentPipelineViolations(body)).toEqual([]);
  });

  it("an agenda-packet arm filing into .attachment is OUT OF SCOPE — it creates no strandable rows", () => {

    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [
            INGEST,
            {
              type: "extract_pdf",
              config: {
                source: "agenda",
                category: "testville.council.attachment",
              },
            },
            LINK,
          ],
        }),
      ],
    });
    expect(listAttachmentPipelineViolations(body)).toEqual([]);
  });

  it("refuses a redrive with only an agenda arm", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          watcherName: "testville-council-structural-onbase",
          platform: MeetingPlatform.Onbase,
          viewId: null,
          actions: [
            INGEST,
            {
              type: "extract_pdf",
              config: {
                source: "agenda",
                category: "testville.council.agenda",
              },
            },
            LINK,
            REDRIVE,
          ],
        }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(
      /declares redrive_stranded_attachments but has no extract_pdf action with source "attachments"/,
    );
  });

  it("but that same body IS flagged if it declares a redrive it cannot perform", () => {

    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [
            INGEST,
            {
              type: "extract_pdf",
              config: {
                source: "agenda",
                category: "testville.council.attachment",
              },
            },
            LINK,
            REDRIVE,
          ],
        }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(
      /declares redrive_stranded_attachments but has no extract_pdf action with source "attachments"/,
    );
  });
});

describe("listAttachmentPipelineViolations — violations", () => {
  it("flags a missing link_meeting_documents action", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({ actions: [INGEST, EXTRACT_ATTACHMENTS, REDRIVE] }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations.length).toBe(1);
    expect(violations[0]).toMatch(/declares no link_meeting_documents action/);
    expect(violations[0]).toMatch(/testville\.council/);
  });

  it("flags a missing redrive_stranded_attachments action", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({ actions: [INGEST, EXTRACT_ATTACHMENTS, LINK] }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations.length).toBe(1);
    expect(violations[0]).toMatch(
      /declares no redrive_stranded_attachments action/,
    );
    expect(violations[0]).toMatch(/maxReopensPerRun: "25"/);
  });

  it("flags both when neither reconciliation action is declared", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({ actions: [INGEST, EXTRACT_ATTACHMENTS] }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations.length).toBe(2);
  });

  it("flags a config mismatch on link_meeting_documents (wrong body)", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [
            INGEST,
            EXTRACT_ATTACHMENTS,
            {
              type: "link_meeting_documents",
              config: { bodySlug: "other-body", jurisdiction: "testville" },
            },
            REDRIVE,
          ],
        }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations.length).toBe(2);
    expect(violations[0]).toMatch(
      /declares link_meeting_documents with config \{bodySlug: "other-body"/,
    );
    expect(violations[1]).toMatch(/declares no link_meeting_documents action/);
  });

  it("flags a config mismatch on redrive_stranded_attachments (wrong jurisdiction)", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [
            INGEST,
            EXTRACT_ATTACHMENTS,
            LINK,
            {
              type: "redrive_stranded_attachments",
              config: {
                bodySlug: "council",
                jurisdiction: "otherville",
                maxReopensPerRun: "25",
              },
            },
          ],
        }),
      ],
    });
    const violations = listAttachmentPipelineViolations(body);
    expect(violations.length).toBe(2);
    expect(violations[0]).toMatch(
      /declares redrive_stranded_attachments with config/,
    );
    expect(violations[1]).toMatch(
      /declares no redrive_stranded_attachments action/,
    );
  });

  it.each([
    [undefined, "absent"],
    ["abc", "non-numeric"],
    ["0", "non-positive"],
    ["1.5", "non-integer round-trip"],
  ])(
    "flags a malformed maxReopensPerRun cap: %j (%s)",
    (cap: string | undefined, _label: string) => {
      const config: Record<string, string> = {
        bodySlug: "council",
        jurisdiction: "testville",
      };
      if (cap !== undefined) config["maxReopensPerRun"] = cap;
      const body = makeBody({
        meetingSources: [
          makeMeetingSource({
            actions: [
              INGEST,
              EXTRACT_ATTACHMENTS,
              LINK,
              { type: "redrive_stranded_attachments", config },
            ],
          }),
        ],
      });
      const violations = listAttachmentPipelineViolations(body);
      expect(violations.length).toBe(2);
      expect(violations[0]).toMatch(
        /the flood cap must be a positive-integer string/,
      );
      expect(violations[1]).toMatch(
        /declares no redrive_stranded_attachments action/,
      );
    },
  );
});

describe("assertAttachmentPipeline", () => {
  it("does not throw for a satisfying body", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({
          actions: [INGEST, EXTRACT_ATTACHMENTS, LINK, REDRIVE],
        }),
      ],
    });
    assertAttachmentPipeline(body);
  });

  it("throws with every violation joined for a violating body", () => {
    const body = makeBody({
      meetingSources: [
        makeMeetingSource({ actions: [INGEST, EXTRACT_ATTACHMENTS] }),
      ],
    });
    expect(() => assertAttachmentPipeline(body)).toThrow(
      /assertAttachmentPipeline: testville\.council ingests meetings/,
    );
  });
});
