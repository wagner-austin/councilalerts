import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import { describe, expect, it } from "vitest";
import { referenceBodies } from "../../src/source-registry/builders/reference-bodies.js";
import {
  structuralMeetingSource,
  type StructuralPlatform,
  type StructuralSourceArgs,
} from "../../src/source-registry/builders/structural-source.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";

const BODY: StructuralSourceArgs = {
  jurisdiction: "springfield",
  body: "council",
  bodyName: "Springfield City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
};

const PLATFORM: StructuralPlatform = {
  platform: MeetingPlatform.Escribe,
  sourceType: SourceType.EscribeStructural,
  sourceConfig: { bodySlug: "council", jurisdiction: "springfield" },
};

function steps(args: StructuralSourceArgs, platform: StructuralPlatform): readonly string[] {
  return structuralMeetingSource(args, platform).actions.map(({ type, config }) =>
    type === "extract_pdf" ? `${String(config["source"])} -> ${String(config["category"])}` : type,
  );
}

const RECONCILIATION = [
  "link_meeting_documents",
  "redrive_stranded_attachments",
  "transcribe_meeting",
  "redrive_failed_transcriptions",
];

describe("structuralMeetingSource", () => {
  it("names the watcher for its body and platform, and hands the parser's config on as given", () => {
    const { actions, ...source } = structuralMeetingSource(BODY, PLATFORM);
    expect(source).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "springfield-council-escribe",
      sourceType: "escribe_structural",
      sourceConfig: PLATFORM.sourceConfig,
      pollIntervalMinutes: 240,
      bodyName: "Springfield City Council",
      platform: "escribe",
      viewId: null,
      bodyType: "council",
    });
    expect(actions[0]).toEqual({ type: "ingest_meeting", config: { platform: "escribe", jurisdiction: "springfield" } });
  });

  it("extracts attachments, agenda and minutes in that order and reconciles last, when the platform says nothing else", () => {
    expect(steps(BODY, PLATFORM)).toEqual([
      "ingest_meeting",
      "attachments -> springfield.council.attachment",
      "agenda -> springfield.council.agenda",
      "minutes -> springfield.council.minutes",
      ...RECONCILIATION,
    ]);
  });

  it("takes the platform's own steps and order, its agenda category and its view", () => {
    const platform: StructuralPlatform = {
      ...PLATFORM,
      steps: ["attachments", "reconciliation", "agenda"],
      agendaDocType: "attachment",
      viewId: 7,
    };
    expect(steps(BODY, platform)).toEqual([
      "ingest_meeting",
      "attachments -> springfield.council.attachment",
      ...RECONCILIATION,
      "agenda -> springfield.council.attachment",
    ]);
    expect(structuralMeetingSource(BODY, platform).viewId).toBe(7);
  });

  it("only ingests on the schedule tier", () => {
    expect(steps({ ...BODY, ingestionTier: "schedule" }, PLATFORM)).toEqual(["ingest_meeting"]);
  });
});

describe("referenceBodies", () => {
  it("gives every topic one category of the format named, in the order given", () => {
    expect(
      referenceBodies("tech", "html", [
        { body: "compilers", notes: "What compilers do.", description: "Compiler sources." },
        { body: "kernels", notes: "What kernels do.", description: "Kernel sources." },
      ]),
    ).toEqual([
      {
        jurisdiction: "tech",
        ingestionTier: "full",
        body: "compilers",
        notes: "What compilers do.",
        categories: [{ docType: "html", description: "Compiler sources." }],
      },
      {
        jurisdiction: "tech",
        ingestionTier: "full",
        body: "kernels",
        notes: "What kernels do.",
        categories: [{ docType: "html", description: "Kernel sources." }],
      },
    ]);
  });
});
