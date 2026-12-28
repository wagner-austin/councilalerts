import { describe, expect, it } from "vitest";
import { MeetingPlatform } from "@councilalerts/shared";
import {
  AGENCY_DOC_TYPES,
  agendaLinkStructuralSource,
  agencyBody,
  civicclerkStructuralSource,
  civicplusAgendaCenterSource,
  civicplusArchiveCenterSource,
  destinyStructuralSource,
  dnnDigitalAssetsStructuralSource,
  escribeStructuralSource,
  govAccessArchiveSource,
  granicusStructuralSource,
  laserfichePortalStructuralSource,
  legistarStructuralSource,
  onbaseStructuralSource,
  primegovStructuralSource,
  reconciliationActions,
  revizeStructuralSource,
  wordpressYearPagesStructuralSource,
} from "../../src/source-registry/builders/index.js";
import {
  assertAttachmentPipeline,
  listAttachmentPipelineViolations,
} from "../../src/source-registry/types/attachment-pipeline.js";
import {
  assertIngestionTier,
  listIngestionTierViolations,
  type IngestionTier,
} from "../../src/source-registry/types/ingestion-tier.js";
import { assertMeetingSourcesConsistent } from "../../src/source-registry/types/meeting-sources.js";
import {
  assertMinutesSourceDeclared,
  listMinutesSourceViolations,
} from "../../src/source-registry/types/minutes-source.js";
import {
  assertStructuralMeetingParsers,
  listFlatMeetingParserViolations,
} from "../../src/source-registry/types/structural-parsers.js";
import {
  assertTranscriptPipeline,
  listTranscriptPipelineViolations,
} from "../../src/source-registry/types/transcript-pipeline.js";
import { type RegisteredBody } from "../../src/source-registry/types/body.js";
import { LaserficheLayout } from "../../src/clients/laserfiche-portal/layout.js";

function makeSyntheticAgency(ingestionTier: IngestionTier): RegisteredBody {
  const common = {
    jurisdiction: "octa",
    legistarClient: "octa",
    legistarBodyIds: [1],
    body: "board",
    bodyName: "Board of Directors",
    bodyType: "board",
    pollIntervalMinutes: 240,
  } as const;
  return agencyBody({
    jurisdiction: "octa",
    body: "board",
    bodyLabel: "OCTA Board of Directors",
    notes: "Synthetic agency fixture differing only in ingestionTier.",
    ingestionTier,
    meetingSource: (tier) =>
      tier === "schedule"
        ? legistarStructuralSource({ ...common, ingestionTier: "schedule" })
        : legistarStructuralSource({
          ...common,
          minutesMatterTitlePattern: "^ *MINUTES *$",
          ingestionTier: "full",
        }),
  });
}

describe("agencyBody", () => {
  it("derives categories and actions from ingestionTier alone for two otherwise-identical synthetic agencies", () => {
    const scheduleAgency = makeSyntheticAgency("schedule");
    const fullAgency = makeSyntheticAgency("full");

    expect(AGENCY_DOC_TYPES).toEqual(["agenda", "minutes", "attachment"]);

    expect(scheduleAgency.ingestionTier).toBe("schedule");
    expect(scheduleAgency.categories).toEqual([]);
    expect(scheduleAgency.meetingSources).toHaveLength(1);
    expect(scheduleAgency.meetingSources?.[0]?.actions).toEqual([
      {
        type: "ingest_meeting",
        config: { platform: MeetingPlatform.Legistar, jurisdiction: "octa" },
      },
    ]);
    expect(listIngestionTierViolations(scheduleAgency)).toEqual([]);
    expect(listAttachmentPipelineViolations(scheduleAgency)).toEqual([]);
    expect(listTranscriptPipelineViolations(scheduleAgency)).toEqual([]);
    expect(listFlatMeetingParserViolations(scheduleAgency)).toEqual([]);
    expect(listMinutesSourceViolations(scheduleAgency)).toEqual([]);
    expect(assertMeetingSourcesConsistent(scheduleAgency)).toBeUndefined();
    expect(assertIngestionTier(scheduleAgency)).toBeUndefined();
    expect(assertAttachmentPipeline(scheduleAgency)).toBeUndefined();
    expect(assertTranscriptPipeline(scheduleAgency)).toBeUndefined();
    expect(assertStructuralMeetingParsers(scheduleAgency)).toBeUndefined();
    expect(assertMinutesSourceDeclared(scheduleAgency)).toBeUndefined();

    expect(fullAgency.ingestionTier).toBe("full");
    expect(fullAgency.categories).toEqual([
      { docType: "agenda", description: "OCTA Board of Directors agenda" },
      { docType: "minutes", description: "OCTA Board of Directors minutes" },
      {
        docType: "attachment",
        description:
          "OCTA Board of Directors agenda-item attachment (staff reports and exhibits)",
      },
    ]);
    expect(fullAgency.meetingSources).toHaveLength(1);
    expect(fullAgency.meetingSources?.[0]?.actions).toEqual([
      {
        type: "ingest_meeting",
        config: { platform: MeetingPlatform.Legistar, jurisdiction: "octa" },
      },
      {
        type: "extract_pdf",
        config: { source: "attachments", category: "octa.board.attachment" },
      },
      {
        type: "extract_pdf",
        config: { source: "agenda", category: "octa.board.agenda" },
      },
      {
        type: "extract_pdf",
        config: { source: "minutes", category: "octa.board.minutes" },
      },
      ...reconciliationActions("octa", "board"),
    ]);
    expect(listIngestionTierViolations(fullAgency)).toEqual([]);
    expect(listAttachmentPipelineViolations(fullAgency)).toEqual([]);
  });

  it("refuses a meetingSource bound to a different jurisdiction or body", () => {
    expect(() =>
      agencyBody({
        jurisdiction: "octa",
        body: "board",
        bodyLabel: "OCTA Board",
        notes: "wrong jurisdiction",
        ingestionTier: "schedule",
        meetingSource: (tier) =>
          legistarStructuralSource({
            jurisdiction: "metro",
            legistarClient: "metro",
            legistarBodyIds: [1],
            body: "board",
            bodyName: "Board",
            bodyType: "board",
            pollIntervalMinutes: 240,
            ingestionTier: tier,
          }),
      }),
    ).toThrow(
      'AGENCY_SOURCE_MISMATCH: metro-board-legistar is bound to "metro"."board", not octa.board',
    );

    expect(() =>
      agencyBody({
        jurisdiction: "octa",
        body: "board",
        bodyLabel: "OCTA Board",
        notes: "wrong body",
        ingestionTier: "schedule",
        meetingSource: (tier) =>
          legistarStructuralSource({
            jurisdiction: "octa",
            legistarClient: "octa",
            legistarBodyIds: [1],
            body: "committee",
            bodyName: "Committee",
            bodyType: "committee",
            pollIntervalMinutes: 240,
            ingestionTier: tier,
          }),
      }),
    ).toThrow(
      'AGENCY_SOURCE_MISMATCH: octa-committee-legistar is bound to "octa"."committee", not octa.board',
    );
  });

  it("fails closed when meetingSource ignores the tier parameter in either direction", () => {

    expect(() =>
      agencyBody({
        jurisdiction: "octa",
        body: "board",
        bodyLabel: "OCTA Board",
        notes: "forgot tier forwarding",
        ingestionTier: "schedule",
        meetingSource: () =>
          legistarStructuralSource({
            jurisdiction: "octa",
            legistarClient: "octa",
            legistarBodyIds: [1],
            body: "board",
            bodyName: "Board",
            bodyType: "board",
            pollIntervalMinutes: 240,
            minutesMatterTitlePattern: "^ *MINUTES *$",
          }),
      }),
    ).toThrow(/assertIngestionTier: INGESTION_TIER_SCHEDULE_ACTIONS_INVALID/);

    expect(() =>
      agencyBody({
        jurisdiction: "octa",
        body: "board",
        bodyLabel: "OCTA Board",
        notes: "hardcoded schedule",
        ingestionTier: "full",
        meetingSource: () =>
          legistarStructuralSource({
            jurisdiction: "octa",
            legistarClient: "octa",
            legistarBodyIds: [1],
            body: "board",
            bodyName: "Board",
            bodyType: "board",
            pollIntervalMinutes: 240,
            ingestionTier: "schedule",
          }),
      }),
    ).toThrow(
      /AGENCY_SOURCE_TIER_MISMATCH: octa-board-legistar declares only ingest_meeting for full-tier body octa\.board/,
    );
  });

  it("refuses declaring an Orange County council at schedule tier", () => {
    expect(() =>
      agencyBody({
        jurisdiction: "irvine",
        body: "council",
        bodyLabel: "Irvine City Council",
        notes: "OC council must stay full",
        ingestionTier: "schedule",
        meetingSource: (tier) =>
          legistarStructuralSource({
            jurisdiction: "irvine",
            legistarClient: "irvine",
            legistarBodyIds: [1],
            body: "council",
            bodyName: "City Council",
            bodyType: "council",
            pollIntervalMinutes: 240,
            ingestionTier: tier,
          }),
      }),
    ).toThrow(/assertIngestionTier: INGESTION_TIER_OC_COUNCIL_MUST_BE_FULL/);
  });
});

describe("every platform builder emits exactly one ingest_meeting action at schedule tier", () => {
  it("routes all 15 platform meeting-source builders through the shared meetingSourceActions helper", () => {
    const sources = [
      agendaLinkStructuralSource({
        jurisdiction: "test-agency",
        client: "testclient",
        firstYear: 2024,
        boardPrefixes: ["Board"],
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      civicclerkStructuralSource({
        jurisdiction: "test-agency",
        civicclerkTenant: "testtenant",
        civicclerkCategoryId: 1,
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      civicplusAgendaCenterSource({
        jurisdiction: "test-agency",
        siteBaseUrl: "https://example.invalid",
        agendaCenterCategoryId: 1,
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      civicplusArchiveCenterSource({
        jurisdiction: "test-agency",
        siteBaseUrl: "https://example.invalid",
        agendaModuleIds: [1],
        minutesModuleIds: [2],
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      destinyStructuralSource({
        jurisdiction: "test-agency",
        destinyAgencyId: "1",
        destinyMeetingType: "REG",
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      dnnDigitalAssetsStructuralSource({
        jurisdiction: "test-agency",
        pageUrl: "https://example.invalid/meetings",
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      escribeStructuralSource({
        jurisdiction: "test-agency",
        escribeTenant: "testtenant",
        escribeMeetingTypes: ["Board"],
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      govAccessArchiveSource({
        jurisdiction: "test-agency",
        siteBaseUrl: "https://example.invalid",
        yearPagePaths: ["/2026"],
        granicusSubdomain: "testtenant",
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        viewId: 1,
        ingestionTier: "schedule",
      }),
      granicusStructuralSource({
        jurisdiction: "test-agency",
        granicusSubdomain: "testtenant",
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        viewId: 1,
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      laserfichePortalStructuralSource({
        jurisdiction: "test-agency",
        baseUrl: "https://example.invalid/Portal",
        repo: "r-1",
        layout: LaserficheLayout.MeetingFolders,
        meetingsFolderId: 1,
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      legistarStructuralSource({
        jurisdiction: "test-agency",
        legistarClient: "testclient",
        legistarBodyIds: [1],
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      onbaseStructuralSource({
        jurisdiction: "test-agency",
        baseUrl: "https://example.invalid",
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        instanceCode: "cc",
        meetingTypeNamePrefixes: ["BOARD"],
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      primegovStructuralSource({
        jurisdiction: "test-agency",
        primegovTenant: "testtenant",
        primegovCommitteeId: 1,
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      revizeStructuralSource({
        jurisdiction: "test-agency",
        revizeListingUrl: "https://example.invalid/meetings",
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
      wordpressYearPagesStructuralSource({
        jurisdiction: "test-agency",
        baseUrl: "https://example.invalid",
        titlePattern: "(\\d{4})",
        fileRootMoves: [],
        body: "board",
        bodyName: "Board",
        bodyType: "board",
        pollIntervalMinutes: 240,
        ingestionTier: "schedule",
      }),
    ];

    expect(sources).toHaveLength(15);
    for (const source of sources) {
      expect(source.actions).toEqual([
        {
          type: "ingest_meeting",
          config: { platform: source.platform, jurisdiction: "test-agency" },
        },
      ]);
    }
  });
});
