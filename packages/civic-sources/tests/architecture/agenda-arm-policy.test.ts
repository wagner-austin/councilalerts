import { describe, it, expect } from "vitest";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";
import { LaserficheLayout } from "../../src/clients/laserfiche-portal/layout.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type {
  RegisteredBody,
  RegisteredMeetingSource,
  RegisteredWatcherAction,
  RegisteredWatcherSeed,
} from "../../src/index.js";
import {
  civicplusAgendaCenterSource,
  granicusStructuralSource,
  laserfichePortalStructuralSource,
} from "../../src/source-registry/builders/index.js";

function findAgendaArmFaults(body: RegisteredBody): readonly string[] {
  const agendaSlug = `${body.jurisdiction}.${body.body}.agenda`;

  const sources = [
    ...(body.meetingSources ?? []),
    ...(body.documentSources ?? []),
  ];
  const extractArms: readonly RegisteredWatcherAction[] = sources.flatMap(
    (source) =>
      source.actions.filter((action) => action.type === "extract_pdf"),
  );
  const fillers = extractArms.filter(
    (action) => action.config["category"] === agendaSlug,
  );

  const boundedFillers = sources
    .filter(isBoundedArchive)
    .flatMap((source) => source.actions)
    .filter((action) => action.type === "extract_pdf" && action.config["category"] === agendaSlug);
  const agendaArms = extractArms.filter(
    (action) => action.config["source"] === "agenda",
  );

  const faults: string[] = [];

  if (agendaArms.length > 0 && fillers.length === 0) {
    faults.push(
      `${body.jurisdiction}.${body.body}: fetches an agenda, files it as ` +
        agendaArms.map((arm) => String(arm.config["category"])).join(" + "),
    );
  }
  const unbounded = fillers.length - boundedFillers.length;
  if (unbounded > 1 || boundedFillers.length > 1) {
    faults.push(`${agendaSlug}: ${String(fillers.length)} arms`);
  }
  return faults;
}

const LAST_MEETING_DATE_FIELDS: ReadonlyMap<string, string> = new Map([
  ["laserfiche_portal_structural", "laserficheLastMeetingDate"],
  ["civicplus_structural", "agendaCenterLastMeetingDate"],
  ["granicus_structural", "granicusLastMeetingDate"],
]);

function isBoundedArchive(source: RegisteredWatcherSeed): boolean {
  if (source.sourceType === "civicplus_archive_structural" || source.sourceType === "govaccess_archive_structural") {
    return true;
  }
  const field = LAST_MEETING_DATE_FIELDS.get(source.sourceType);
  return field !== undefined && typeof source.sourceConfig[field] === "string";
}

function makeAgendaFixtureSource(
  arms: ReadonlyArray<{ readonly source: string; readonly category: string }>,
): RegisteredMeetingSource {
  return {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: "fixture",
    sourceType: SourceType.OnbaseStructural,
    sourceConfig: {},
    pollIntervalMinutes: 60,
    actions: arms.map((arm) => ({
      type: "extract_pdf",
      config: { source: arm.source, category: arm.category },
    })),
    bodyName: "Fixture",
    platform: MeetingPlatform.Onbase,
    viewId: null,
    bodyType: "committee",
  };
}

describe("the agenda-arm rule", () => {
  it("gives every body that declares an agenda category exactly one arm that fills it", () => {

    expect(SOURCE_REGISTRY.flatMap(findAgendaArmFaults)).toEqual([]);
  });

  it("detects both agenda-arm faults on a body that has them", () => {

    expect(
      findAgendaArmFaults({
        jurisdiction: "irvine",
        body: "zoning-administrator",
        notes: "pre-fix shape",
        ingestionTier: "full",
        categories: [{ docType: "agenda", description: "d" }],
        meetingSources: [
          makeAgendaFixtureSource([
            { source: "agenda", category: "irvine.zoning-administrator.attachment" },
            { source: "minutes", category: "irvine.zoning-administrator.minutes" },
          ]),
        ],
      }),
    ).toEqual([
      "irvine.zoning-administrator: fetches an agenda, files it as " +
        "irvine.zoning-administrator.attachment",
    ]);

    expect(
      findAgendaArmFaults({
        jurisdiction: "irvine",
        body: "finance-commission",
        notes: "over-corrected shape",
        ingestionTier: "full",
        categories: [{ docType: "agenda", description: "d" }],
        meetingSources: [
          makeAgendaFixtureSource([
            { source: "agenda", category: "irvine.finance-commission.agenda" },
          ]),
          makeAgendaFixtureSource([
            { source: "agenda", category: "irvine.finance-commission.agenda" },
          ]),
        ],
      }),
    ).toEqual(["irvine.finance-commission.agenda: 2 arms"]);
  });

  it("admits one archive bounded by a last meeting date beside the source after it, and no second of either", () => {
    const archive = (lastMeetingDate: string | undefined): RegisteredMeetingSource =>
      laserfichePortalStructuralSource({
        jurisdiction: "brea",
        body: "council",
        bodyName: "City Council",
        bodyType: "council",
        pollIntervalMinutes: 240,
        baseUrl: "https://portal.laserfiche.com/Portal",
        repo: "r-7237a073",
        layout: LaserficheLayout.DatedDocuments,
        documentFolderIds: [128790, 129409],
        reportFolderId: 128973,
        ...(lastMeetingDate === undefined ? {} : { lastMeetingDate }),
      });
    const live = makeAgendaFixtureSource([{ source: "agenda", category: "brea.council.agenda" }]);
    const council = (meetingSources: readonly RegisteredMeetingSource[]): RegisteredBody => ({
      jurisdiction: "brea",
      body: "council",
      notes: "split by date",
      ingestionTier: "full",
      categories: [{ docType: "agenda", description: "d" }],
      meetingSources,
    });
    expect([
      findAgendaArmFaults(council([live, archive("2023-10-22")])),
      findAgendaArmFaults(council([live, archive(undefined)])),
      findAgendaArmFaults(council([archive("2023-10-22"), archive("2019-12-31")])),
      findAgendaArmFaults(council([live, live, archive("2023-10-22")])),
    ]).toEqual([
      [],
      ["brea.council.agenda: 2 arms"],
      ["brea.council.agenda: 2 arms"],
      ["brea.council.agenda: 3 arms"],
    ]);
  });

  it("reads a Granicus view bounded by a last meeting date as one archive too", () => {
    const view = (lastMeetingDate: string | undefined): RegisteredMeetingSource =>
      granicusStructuralSource({
        jurisdiction: "laguna-beach",
        granicusSubdomain: "lagunabeachcity",
        body: "council",
        bodyName: "City Council",
        bodyType: "council",
        viewId: 3,
        pollIntervalMinutes: 240,
        ...(lastMeetingDate === undefined ? {} : { lastMeetingDate }),
      });
    const live = makeAgendaFixtureSource([{ source: "agenda", category: "laguna-beach.council.agenda" }]);
    const council = (meetingSources: readonly RegisteredMeetingSource[]): RegisteredBody => ({
      jurisdiction: "laguna-beach",
      body: "council",
      notes: "split by date",
      ingestionTier: "full",
      categories: [{ docType: "agenda", description: "d" }],
      meetingSources,
    });
    expect([
      findAgendaArmFaults(council([live, view("2025-08-11")])),
      findAgendaArmFaults(council([live, view(undefined)])),
    ]).toEqual([[], ["laguna-beach.council.agenda: 2 arms"]]);
  });

  it("reads an AgendaCenter category bounded by a last meeting date as one archive too", () => {
    const category = (lastMeetingDate: string | undefined): RegisteredMeetingSource =>
      civicplusAgendaCenterSource({
        jurisdiction: "san-clemente",
        body: "council",
        bodyName: "City Council",
        bodyType: "council",
        pollIntervalMinutes: 240,
        siteBaseUrl: "https://www.sanclemente.gov",
        agendaCenterCategoryId: 13,
        ...(lastMeetingDate === undefined ? {} : { lastMeetingDate }),
      });
    const live = makeAgendaFixtureSource([{ source: "agenda", category: "san-clemente.council.agenda" }]);
    const council = (meetingSources: readonly RegisteredMeetingSource[]): RegisteredBody => ({
      jurisdiction: "san-clemente",
      body: "council",
      notes: "split by date",
      ingestionTier: "full",
      categories: [{ docType: "agenda", description: "d" }],
      meetingSources,
    });
    expect([
      findAgendaArmFaults(council([live, category("2022-09-05")])),
      findAgendaArmFaults(council([live, category(undefined)])),
    ]).toEqual([[], ["san-clemente.council.agenda: 2 arms"]]);
  });
});
