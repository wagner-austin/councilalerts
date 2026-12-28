import { describe, expect, it } from "vitest";
import {
  granicusStructuralSource,
  legistarStructuralSource,
  onbaseStructuralSource,
  reconciliationActions,
} from "../../src/source-registry/builders/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import { CategorySlug, isMember } from "@councilalerts/shared";
import { LoneMinutesReport } from "../../src/parsers/meeting/minutes-by-date.js";
import { GranicusAgendaHost } from "../../src/source-registry/types/granicus-agenda-host.js";
import { LEGISTAR } from "./_fixtures.js";
import { GRANICUS_MINUTES_APPROVALS, LEGISTAR_MINUTES_APPROVALS } from "./_minutes-approvals.js";

describe("reconciliationActions", () => {
  it("returns link, attachment redrive, transcription and transcription redrive, scoped to the body", () => {

    expect(reconciliationActions("tustin", "council")).toEqual([
      { type: "link_meeting_documents", config: { bodySlug: "council", jurisdiction: "tustin" } },
      {
        type: "redrive_stranded_attachments",
        config: { bodySlug: "council", jurisdiction: "tustin", maxReopensPerRun: "25" },
      },
      { type: "transcribe_meeting", config: { bodySlug: "council", jurisdiction: "tustin" } },
      { type: "redrive_failed_transcriptions", config: { bodySlug: "council", jurisdiction: "tustin" } },
    ]);
  });
});

describe("legistarStructuralSource", () => {
  it("builds the full Legistar source with the workspace-default first poll", () => {
    const source = legistarStructuralSource(LEGISTAR);
    expect(source).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "tustin-council-legistar",
      sourceType: "legistar_structural",
      sourceConfig: {
        legistarClient: "tustinca",
        legistarBodyIds: [138],
        jurisdiction: "tustin",
        bodySlug: "council",
        minutesMatterTitlePattern: "^ *MINUTES *$",
      },
      pollIntervalMinutes: 240,
      actions: [
        { type: "ingest_meeting", config: { platform: "legistar", jurisdiction: "tustin" } },
        { type: "extract_pdf", config: { source: "attachments", category: "tustin.council.attachment" } },
        { type: "extract_pdf", config: { source: "agenda", category: "tustin.council.agenda" } },
        { type: "extract_pdf", config: { source: "minutes", category: "tustin.council.minutes" } },
        ...reconciliationActions("tustin", "council"),
      ],
      bodyName: "City Council",
      platform: "legistar",
      viewId: null,
      bodyType: "council",
    });
    expect("bootstrapMaxAgeDays" in source).toBe(false);
  });

  it("files the meeting-level agenda as an attachment when another source fills .agenda", () => {
    const source = legistarStructuralSource({ ...LEGISTAR, agendaDocType: "attachment" });
    expect(source.actions.filter((a) => a.type === "extract_pdf").map((a) => a.config)).toEqual([
      { source: "attachments", category: "tustin.council.attachment" },
      { source: "agenda", category: "tustin.council.attachment" },
      { source: "minutes", category: "tustin.council.minutes" },
    ]);
  });

  it("carries an explicit first-poll window, including null for the whole archive", () => {
    expect(legistarStructuralSource({ ...LEGISTAR, bootstrapMaxAgeDays: null }).bootstrapMaxAgeDays).toBeNull();
    expect(legistarStructuralSource({ ...LEGISTAR, bootstrapMaxAgeDays: 365 }).bootstrapMaxAgeDays).toBe(365);
  });

  it("turns on the body-wide minutes-approval join only when the body declares it", () => {
    const declared = legistarStructuralSource({
      ...LEGISTAR,
      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    });
    expect(declared.sourceConfig["minutesApprovalLoneReport"]).toBe("cover-memo");
    expect("minutesOtherBodyNames" in declared.sourceConfig).toBe(false);
    expect("minutesApprovalLoneReport" in legistarStructuralSource(LEGISTAR).sourceConfig).toBe(false);
  });
});

describe("granicusStructuralSource", () => {
  const args = {
    jurisdiction: "tustin",
    granicusSubdomain: "tustin",
    body: "council",
    bodyName: "City Council",
    bodyType: "council",
    viewId: 5,
    pollIntervalMinutes: 60,
  } as const;

  it("transcribes through the reconciliation actions, then extracts the agenda", () => {
    const source = granicusStructuralSource(args);
    expect(source).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "tustin-council-granicus",
      sourceType: "granicus_structural",
      sourceConfig: { viewId: 5, bodySlug: "council", jurisdiction: "tustin", granicusSubdomain: "tustin" },
      pollIntervalMinutes: 60,
      actions: [
        { type: "ingest_meeting", config: { platform: "granicus", jurisdiction: "tustin" } },
        { type: "extract_pdf", config: { source: "attachments", category: "tustin.council.attachment" } },
        { type: "extract_pdf", config: { source: "minutes", category: "tustin.council.minutes" } },
        { type: "link_meeting_documents", config: { bodySlug: "council", jurisdiction: "tustin" } },
        {
          type: "redrive_stranded_attachments",
          config: { bodySlug: "council", jurisdiction: "tustin", maxReopensPerRun: "25" },
        },
        { type: "transcribe_meeting", config: { bodySlug: "council", jurisdiction: "tustin" } },

        { type: "redrive_failed_transcriptions", config: { bodySlug: "council", jurisdiction: "tustin" } },
        { type: "extract_pdf", config: { source: "agenda", category: "tustin.council.agenda" } },
      ],
      bodyName: "City Council",
      platform: "granicus",
      viewId: 5,
      bodyType: "council",
    });
  });

  it("files the meeting-level agenda as an attachment when another source fills .agenda", () => {
    const filed = granicusStructuralSource({ ...args, agendaDocType: "attachment" }).actions.filter((a) => a.type === "extract_pdf");
    expect(filed.map((a) => a.config)).toEqual([
      { source: "attachments", category: "tustin.council.attachment" },
      { source: "minutes", category: "tustin.council.minutes" },
      { source: "agenda", category: "tustin.council.attachment" },
    ]);
  });

  it("carries a title filter into the source config only when given", () => {
    expect(granicusStructuralSource({ ...args, titlePattern: "city council" }).sourceConfig).toEqual({
      viewId: 5,
      bodySlug: "council",
      jurisdiction: "tustin",
      granicusSubdomain: "tustin",
      titlePattern: "city council",
    });
    expect("titlePattern" in granicusStructuralSource(args).sourceConfig).toBe(false);
  });

  it("carries a declared agenda host into the source config only when given", () => {
    expect(
      granicusStructuralSource({ ...args, agendaHost: GranicusAgendaHost.Questys }).sourceConfig,
    ).toEqual({
      viewId: 5,
      bodySlug: "council",
      jurisdiction: "tustin",
      granicusSubdomain: "tustin",
      agendaHost: "questys",
    });
    expect("agendaHost" in granicusStructuralSource(args).sourceConfig).toBe(false);
  });

  it("carries a declared Laserfiche minutes host into the source config only when given", () => {
    const host = { baseUrl: "https://portal.laserfiche.com", repo: "r-d37070b7", documentFolderIds: [180871] };
    expect(granicusStructuralSource({ ...args, minutesHost: host }).sourceConfig).toEqual({
      viewId: 5,
      bodySlug: "council",
      jurisdiction: "tustin",
      granicusSubdomain: "tustin",
      minutesHost: "laserfiche-portal",
      laserficheBaseUrl: "https://portal.laserfiche.com",
      laserficheRepo: "r-d37070b7",
      laserficheDocumentFolderIds: [180871],
    });
    expect("minutesHost" in granicusStructuralSource(args).sourceConfig).toBe(false);
  });

  it("carries a minutes-approval declaration into the source config only when given, other-body names only when named", () => {

    const lone = { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes };
    const base = { viewId: 5, bodySlug: "council", jurisdiction: "tustin", granicusSubdomain: "tustin" };
    expect(granicusStructuralSource({ ...args, minutesApprovals: lone }).sourceConfig).toEqual({
      ...base,
      minutesApprovalLoneReport: "minutes",
    });
    expect(granicusStructuralSource({ ...args, minutesApprovals: lone, parserMinutesJoin: true }).sourceConfig).toEqual({
      ...base,
      granicusLoneMinutesReport: "minutes",
      minutesApprovalLoneReport: "minutes",
    });
    const named = { minutesOtherBodyNames: ["Housing Authority"], loneMinutesReport: LoneMinutesReport.CoverMemo };
    expect(granicusStructuralSource({ ...args, minutesApprovals: named }).sourceConfig).toEqual({
      ...base,
      minutesApprovalLoneReport: "cover-memo",
      minutesOtherBodyNames: ["Housing Authority"],
    });
    const undeclared = granicusStructuralSource(args).sourceConfig;
    expect(["granicusLoneMinutesReport", "minutesApprovalLoneReport"].filter((field) => field in undeclared)).toEqual([]);
  });

  it("transcribes whatever else it is declared with: a title filter, an agenda host or a last meeting date", () => {
    const declared = [
      granicusStructuralSource({ ...args, titlePattern: "city council" }),
      granicusStructuralSource({ ...args, agendaHost: GranicusAgendaHost.Questys }),
      granicusStructuralSource({ ...args, lastMeetingDate: "2025-08-11" }),
    ];
    for (const source of declared) {
      expect(source.actions.map((a) => a.type)).toEqual([
        "ingest_meeting",
        "extract_pdf",
        "extract_pdf",
        "link_meeting_documents",
        "redrive_stranded_attachments",
        "transcribe_meeting",
        "redrive_failed_transcriptions",
        "extract_pdf",
      ]);
    }
  });
});

describe("onbaseStructuralSource", () => {
  const args = {
    jurisdiction: "mission-viejo",
    baseUrl: "https://dms.missionviejo.gov",
    body: "council",
    bodyName: "City Council",
    bodyType: "council",
    instanceCode: "cc",
    meetingTypeNamePrefixes: ["CITY COUNCIL"],
    pollIntervalMinutes: 240,
  } as const;

  it("files the meeting-level agenda under .agenda and ends with the reconciliation pair", () => {
    expect(onbaseStructuralSource(args)).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "mission-viejo-council-onbase",
      sourceType: "onbase_structural",
      sourceConfig: {
        instanceCode: "cc",
        baseUrl: "https://dms.missionviejo.gov",
        jurisdiction: "mission-viejo",
        bodySlug: "council",
        meetingTypeNamePrefixes: ["CITY COUNCIL"],
      },
      pollIntervalMinutes: 240,
      actions: [
        { type: "ingest_meeting", config: { platform: "onbase", jurisdiction: "mission-viejo" } },
        { type: "extract_pdf", config: { source: "attachments", category: "mission-viejo.council.attachment" } },
        { type: "extract_pdf", config: { source: "minutes", category: "mission-viejo.council.minutes" } },
        { type: "extract_pdf", config: { source: "agenda", category: "mission-viejo.council.agenda" } },
        ...reconciliationActions("mission-viejo", "council"),
      ],
      bodyName: "City Council",
      platform: "onbase",
      viewId: null,
      bodyType: "council",
    });
  });

  it("files the meeting-level agenda as an attachment when another source fills .agenda", () => {
    const source = onbaseStructuralSource({ ...args, agendaDocType: "attachment" });
    expect(source.actions.filter((a) => a.type === "extract_pdf").map((a) => a.config)).toEqual([
      { source: "attachments", category: "mission-viejo.council.attachment" },
      { source: "minutes", category: "mission-viejo.council.minutes" },
      { source: "agenda", category: "mission-viejo.council.attachment" },
    ]);
  });

  it("scopes a shared SPA to the body with the OBPA agency when given", () => {
    const source = onbaseStructuralSource({ ...args, obpaAgency: "CITY COUNCIL" });
    expect(source.sourceConfig["obpaAgency"]).toBe("CITY COUNCIL");
  });

  it("declares the meeting-row release's meeting-type ids only when given", () => {
    const rows = onbaseStructuralSource({ ...args, searchMeetingTypeIds: [104, 105] });
    expect(rows.sourceConfig["searchMeetingTypeIds"]).toEqual([104, 105]);
    expect("searchMeetingTypeIds" in onbaseStructuralSource(args).sourceConfig).toBe(false);
  });
});

describe("the Orange County councils in SOURCE_REGISTRY", () => {
  const COUNCILS: readonly (readonly [string, string, string])[] = [
    ["costa-mesa", "costamesa", "^ *MINUTES *$"],
    ["fullerton", "fullerton", "MEETING MINUTES *$"],
    ["huntington-beach", "huntingtonbeach", "^ *Approved? and Adopt(ed)? Minutes *$"],
    ["newport-beach", "newportbeach", "^ *(Minutes (for|of) |Approval of Minutes)"],
    [
      "city-of-orange",
      "cityoforange",
      "^ *Approval of (meeting )?minutes of the (City of Orange )?City Council",
    ],
    ["san-clemente", "san-clemente", "^ *APPROV(E|AL OF) .*(COUNCIL.*MINUTES|MINUTES.*COUNCIL)"],
    ["westminster", "westminsterca", "^ *Minutes of the City Council"],
  ];

  const MINUTES_TITLES: ReadonlyMap<string, { readonly keep: readonly string[]; readonly drop: readonly string[] }> =
    new Map([
      ["costa-mesa", { keep: ["MINUTES"], drop: ["AUGUST 8, 2022 UNOFFICIAL MEETING MINUTES"] }],
      [
        "fullerton",
        {
          keep: [
            "APRIL 21, 2026 MEETING MINUTES",
            "OCTOBER 17, 2017 MEETING AND OCTOBER 26, 2017 SPECIAL MEETING MINUTES",
          ],
          drop: ["Minutes of the Library Board"],
        },
      ],
      [
        "huntington-beach",
        {
          keep: ["Approve and Adopt Minutes", "Approved and Adopted Minutes"],
          drop: ["Finance Commission Meeting Minutes of May 22, 2019"],
        },
      ],
      [
        "newport-beach",
        {
          keep: [
            "Minutes for the March 10, 2026, City Council Meeting",
            "Minutes of the October 13, 2015 Study Session and Regular Meeting",
            "Approval of Minutes",
          ],
          drop: ["Recommendation:  Approve minutes as presented."],
        },
      ],
      [
        "city-of-orange",
        {
          keep: [
            "Approval of minutes of the City of Orange City Council Regular Meeting held on September 9, 2025",
            "Approval of meeting minutes of the City Council of the City of Orange for the June 10, 2025 Regular Meeting",
          ],
          drop: ["Approval of minutes of the Planning Commission"],
        },
      ],
      [
        "san-clemente",
        {
          keep: [
            "APPROVE THE CITY COUNCIL SPECIAL MEETING MINUTES OF OCTOBER 3, 2022.",
            "APPROVE THE MINUTES OF THE JOINT CITY COUNCIL MEETING OF AUGUST 30, 2022.",

            "APPROVAL OF THE CITY COUNCIL REGULAR MEETING MINUTES OF OCTOBER 17, 2023.",
          ],
          drop: [
            "ZONING ADMINISTRATOR ADJOURNED MEETING MINUTES OF APRIL 21, 2026.",
            "PLANNING COMMISSION REGULAR MEETING MINUTES OF JUNE 3, 2026.",

            "PLANNING COMMISSION REGULAR MEETING MINUTES OF SEPTEMBER 20, 2023.",
          ],
        },
      ],
      [
        "westminster",
        {
          keep: [
            "Minutes of the City Council and the Successor Agency to the Westminster Redevelopment Agency",
            "Minutes of the City Council/Successor Agency to the Westminster Redevelopment Agency",
          ],
          drop: ["Minutes of the Planning Commission"],
        },
      ],
    ]);

  const GRANICUS_COUNCILS: readonly (readonly [string, string, number])[] = [
    ["aliso-viejo", "alisoviejoca", 3],
    ["rancho-santa-margarita", "cityofrsm", 2],
    ["san-juan-capistrano", "sjc", 2],
    ["tustin", "tustin", 5],
    ["placentia", "placentia", 4],
  ];

  const GRANICUS_ACTION_TYPES: readonly string[] = [
    "ingest_meeting",
    "extract_pdf",
    "extract_pdf",
    "link_meeting_documents",
    "redrive_stranded_attachments",
    "transcribe_meeting",
    "redrive_failed_transcriptions",
    "extract_pdf",
  ];

  const GRANICUS_ARCHIVE_COUNCILS: readonly (readonly [string, string, number, string, Record<string, string>])[] = [

    ["westminster", "westminsterca", 2, "legistar", { granicusItemsDeferTo: "legistar_event_id" }],

    [
      "mission-viejo",
      "missionviejo",
      25,
      "onbase",
      { agendaHost: "onbase", granicusItemsDeferTo: "onbase_mtg_id", minutesApprovalLoneReport: "cover-memo" },
    ],
  ];

  it("declares the Granicus archive view second for Westminster and Mission Viejo, filtered and transcribed", () => {
    for (const [jurisdiction, subdomain, viewId, primary, host] of GRANICUS_ARCHIVE_COUNCILS) {
      const bodies = SOURCE_REGISTRY.filter((b) => b.jurisdiction === jurisdiction);
      expect(bodies.map((b) => b.body)).toEqual(["council"]);
      const sources = bodies[0]?.meetingSources ?? [];
      expect(sources.map((s) => String(s.platform))).toEqual([primary, "granicus"]);
      expect(sources[1]?.sourceConfig).toEqual({
        viewId,
        bodySlug: "council",
        jurisdiction,
        granicusSubdomain: subdomain,
        titlePattern: "city council",
        ...host,
      });
      expect(sources[1]?.watcherName).toBe(`${jurisdiction}-council-granicus`);
      expect(sources[1]?.bootstrapMaxAgeDays).toBeNull();

      expect(sources[1]?.actions.map((a) => a.type)).toEqual(GRANICUS_ACTION_TYPES);
      expect(isMember(`${jurisdiction}.council.transcript`, CategorySlug)).toBe(true);
    }
  });

  const PLACENTIA_MINUTES_HOST = {
    minutesHost: "laserfiche-portal",
    laserficheBaseUrl: "https://portal.laserfiche.com/Portal",
    laserficheRepo: "r-d37070b7",
    laserficheDocumentFolderIds: [180871],
    minutesOwner: "host",
  } as const;

  it("declares each Granicus council once, filtered to council meetings and transcribed, Placentia with its minutes host", () => {
    for (const [jurisdiction, subdomain, viewId] of GRANICUS_COUNCILS) {
      const bodies = SOURCE_REGISTRY.filter((b) => b.jurisdiction === jurisdiction);
      expect(bodies.map((b) => b.body)).toEqual(["council"]);
      const source = bodies[0]?.meetingSources?.[0];
      expect(source?.sourceConfig).toEqual({
        viewId,
        bodySlug: "council",
        jurisdiction,
        granicusSubdomain: subdomain,
        titlePattern: "city council",
        ...(jurisdiction === "placentia" ? PLACENTIA_MINUTES_HOST : {}),
        ...GRANICUS_MINUTES_APPROVALS.get(jurisdiction),
      });
      expect(source?.actions.map((a) => a.type)).toEqual(GRANICUS_ACTION_TYPES);
      expect(isMember(`${jurisdiction}.council.transcript`, CategorySlug)).toBe(true);
    }
  });

  it("declares each council once, on its agency's Legistar BodyId 138 and Huntington Beach's also on 231, with slugs in CategorySlug", () => {
    for (const [jurisdiction, client, minutesMatterTitlePattern] of COUNCILS) {
      const bodies = SOURCE_REGISTRY.filter((b) => b.jurisdiction === jurisdiction);
      expect(bodies.map((b) => b.body)).toEqual(["council"]);
      const source = bodies[0]?.meetingSources?.[0];

      const agendaHost =
        jurisdiction === "san-clemente"
          ? {
            agendaHost: "civicplus-agendacenter",
            agendaCenterBaseUrl: "https://www.sanclemente.gov",
            agendaCenterCategoryId: 13,
          }
          : {};
      expect(source?.sourceConfig).toEqual({
        legistarClient: client,

        legistarBodyIds: jurisdiction === "huntington-beach" ? [138, 231] : [138],
        jurisdiction,
        bodySlug: "council",
        minutesMatterTitlePattern,
        ...agendaHost,
        ...LEGISTAR_MINUTES_APPROVALS.get(jurisdiction),
      });
      expect(isMember(`${jurisdiction}.council.agenda`, CategorySlug)).toBe(true);

      expect(isMember(`${jurisdiction}.council.transcript`, CategorySlug)).toBe(true);
    }
  });

  it("declares an AgendaCenter agenda host on Los Alamitos's CivicClerk council alone", () => {

    const civicclerk = SOURCE_REGISTRY.flatMap((b) => b.meetingSources ?? []).filter(
      (s) => s.sourceType === "civicclerk_structural",
    );
    expect(civicclerk.map((s) => s.watcherName).sort()).toEqual([
      "fountain-valley-council-civicclerk",
      "la-palma-council-civicclerk",
      "laguna-hills-council-civicclerk",
      "los-alamitos-council-civicclerk",
    ]);
    const hosted = civicclerk.filter((s) => "agendaHost" in s.sourceConfig);
    expect(hosted.map((s) => s.watcherName)).toEqual(["los-alamitos-council-civicclerk"]);
    expect(hosted[0]?.sourceConfig).toMatchObject({
      agendaHost: "civicplus-agendacenter",
      agendaCenterBaseUrl: "https://www.cityoflosalamitos.org",
      agendaCenterCategoryId: 5,
    });
  });

  it("gives each council a minutes pattern that keeps its measured titles and leaves other bodies' out", () => {
    expect([...MINUTES_TITLES.keys()]).toEqual(COUNCILS.map(([jurisdiction]) => jurisdiction));
    for (const [jurisdiction, , minutesMatterTitlePattern] of COUNCILS) {
      const pattern = new RegExp(minutesMatterTitlePattern, "i");
      const titles = MINUTES_TITLES.get(jurisdiction);
      expect(titles?.keep.filter((t) => !pattern.test(t))).toEqual([]);
      expect(titles?.drop.filter((t) => pattern.test(t))).toEqual([]);
    }
  });
});
