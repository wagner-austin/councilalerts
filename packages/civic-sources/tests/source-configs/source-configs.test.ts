import { describe, expect, it } from "vitest";
import { z } from "zod";
import { PlatformKeyType, SourceType } from "@councilalerts/shared";
import { AgendaHost, LaserficheLayout, LoneMinutesReport } from "../../src/index.js";
import type { RequireExplicitKeys } from "../../src/source-configs/_primitives.js";
import {
  SOURCE_CONFIG_DECODERS,
  decodeSourceConfig,
  laserficheRecordsDate,
  parseAgendaLinkSourceConfig,
  parseCivicClerkSourceConfig,
  parseCivicPlusAgendaCenterSourceConfig,
  parseCivicPlusArchiveCenterSourceConfig,
  parseDestinySourceConfig,
  parseDnnDigitalAssetsSourceConfig,
  parseEScribeSourceConfig,
  parseGovAccessArchiveSourceConfig,
  parseGranicusStructuralSourceConfig,
  parseLaserfichePortalSourceConfig,
  parseLegistarSourceConfig,
  parseOnBaseObpaSourceConfig,
  parseOnBaseStructuralSourceConfig,
  parsePrimeGovSourceConfig,
  parseProvoxStructuralSourceConfig,
  parseRevizeSourceConfig,
  parseWordpressYearPagesSourceConfig,
  parseYoutubeChannelSourceConfig,
} from "../../src/source-configs/index.js";

describe("SOURCE_CONFIG_DECODERS and decodeSourceConfig", () => {
  it("covers every SourceType and returns concrete typed configs", () => {
    expect(Object.keys(SOURCE_CONFIG_DECODERS).sort()).toEqual(Object.values(SourceType).sort());
    const yt = decodeSourceConfig(SourceType.YoutubeChannel, { channelId: "UC123" });
    expect(yt.channelId).toBe("UC123");
    const revize = decodeSourceConfig(SourceType.RevizeStructural, {
      revizeListingUrl: "https://www.stantonca.gov/list.php",
      jurisdiction: "stanton",
      bodySlug: "council",
    });
    expect(revize.revizeListingUrl).toBe("https://www.stantonca.gov/list.php");
  });
});

describe("parseGranicusStructuralSourceConfig and parseGovAccessArchiveSourceConfig", () => {
  const baseGranicus = {
    granicusSubdomain: "irvine",
    viewId: 68,
    jurisdiction: "irvine",
    bodySlug: "council",
  };

  it("decodes Granicus canonical and optional fields and rejects unknown keys", () => {
    expect(parseGranicusStructuralSourceConfig(baseGranicus)).toEqual({
      ...baseGranicus,
      titlePattern: undefined,
      agendaHost: "granicus",
      minutesHost: null,
      minutesApprovals: null,
      lastMeetingDate: null,
      itemsDeferTo: null,
      legistarRecordings: null,
    });
    expect(
      parseGranicusStructuralSourceConfig({
        ...baseGranicus,
        titlePattern: "city council",
        agendaHost: "questys",
        minutesHost: "laserfiche-portal",
        laserficheBaseUrl: "https://portal.laserfiche.com",
        laserficheRepo: "r-1",
        laserficheDocumentFolderIds: [1],
        minutesOwner: "host",
        granicusLoneMinutesReport: "minutes",
        minutesApprovalLoneReport: "minutes",
        minutesOtherBodyNames: ["Housing"],
        granicusLastMeetingDate: "2025-08-11",
        granicusItemsDeferTo: "legistar_event_id",
        legistarClient: "fullerton",
        legistarBodyIds: [138],
      }),
    ).toMatchObject({
      titlePattern: "city council",
      agendaHost: "questys",
      lastMeetingDate: "2025-08-11",
      itemsDeferTo: PlatformKeyType.LegistarEventId,
      legistarRecordings: { legistarClient: "fullerton", legistarBodyIds: [138] },
    });
    expect(parseGranicusStructuralSourceConfig({ ...baseGranicus, agendaHost: "onbase" }).agendaHost).toBe("onbase");
    expect(parseGranicusStructuralSourceConfig({ ...baseGranicus, agendaHost: "granicus" }).agendaHost).toBe("granicus");
    expect(parseGranicusStructuralSourceConfig({ ...baseGranicus, granicusLastMeetingDate: null }).lastMeetingDate).toBeNull();
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, unknownKey: 1 })).toThrow(/sourceConfig:/);
  });

  it("refuses invalid Granicus agendaHost, Legistar pair, date, defer-to, regex, and minutes declarations", () => {
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, agendaHost: "legistar" })).toThrow(
      "GRANICUS_AGENDA_HOST_UNKNOWN",
    );
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, legistarClient: "hb" })).toThrow(
      "sourceConfig.legistarBodyIds",
    );
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, legistarBodyIds: [138] })).toThrow(
      "sourceConfig.legistarClient",
    );
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, granicusItemsDeferTo: "bogus" })).toThrow(
      "sourceConfig.granicusItemsDeferTo",
    );
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, granicusLastMeetingDate: "2025-02-30" })).toThrow(
      /sourceConfig\.granicusLastMeetingDate/,
    );
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, titlePattern: "[" })).toThrow(
      /sourceConfig\.titlePattern/,
    );
    expect(() =>
      parseGranicusStructuralSourceConfig({ ...baseGranicus, minutesApprovalLoneReport: "bogus" }),
    ).toThrow("sourceConfig.minutesApprovalLoneReport");
    expect(() =>
      parseGranicusStructuralSourceConfig({ ...baseGranicus, minutesOtherBodyNames: ["Housing"] }),
    ).toThrow("MINUTES_APPROVALS_UNDECLARED");
    expect(() => parseGranicusStructuralSourceConfig({ ...baseGranicus, viewId: "68" })).toThrow(
      /sourceConfig\.viewId/,
    );
  });

  it("decodes govAccess archive configs strictly", () => {
    const base = {
      baseUrl: "https://www.costamesaca.gov",
      govAccessYearPagePaths: ["/2020"],
      jurisdiction: "costa-mesa",
      bodySlug: "council",
      granicusSubdomain: "costamesa",
      viewId: 10,
    };
    expect(parseGovAccessArchiveSourceConfig({ ...base, titlePattern: "city council" })).toEqual({
      baseUrl: "https://www.costamesaca.gov",
      yearPagePaths: ["/2020"],
      jurisdiction: "costa-mesa",
      bodySlug: "council",
      granicusSubdomain: "costamesa",
      viewId: 10,
      titlePattern: "city council",
    });
    expect(parseGovAccessArchiveSourceConfig(base).titlePattern).toBeUndefined();
    expect(() => parseGovAccessArchiveSourceConfig({ ...base, extra: 1 })).toThrow(/sourceConfig:/);
  });
});

describe("OnBase, Provox, and YouTube decoders", () => {
  it("decodes OnBase structural and OBPA configs strictly", () => {
    const base = {
      instanceCode: "",
      baseUrl: "https://dms.missionviejo.gov",
      jurisdiction: "mission-viejo",
      bodySlug: "council",
      meetingTypeNamePrefixes: ["City Council"],
    };
    expect(parseOnBaseStructuralSourceConfig({ ...base, obpaAgency: "", searchMeetingTypeIds: [104] })).toEqual({
      ...base,
      obpaAgency: undefined,
      searchMeetingTypeIds: [104],
    });
    expect(parseOnBaseStructuralSourceConfig({ ...base, obpaAgency: "ZA" }).obpaAgency).toBe("ZA");
    expect(parseOnBaseStructuralSourceConfig(base).searchMeetingTypeIds).toBeUndefined();
    expect(() => parseOnBaseStructuralSourceConfig({ ...base, meetingTypeNamePrefixes: [] })).toThrow(/must not be empty/);
    expect(() => parseOnBaseStructuralSourceConfig({ ...base, searchMeetingTypeIds: [] })).toThrow(/must not be empty/);
    expect(() => parseOnBaseStructuralSourceConfig({ ...base, extra: 1 })).toThrow(/sourceConfig:/);

    const obpa = {
      baseUrl: "https://records.cityofirvine.org",
      docTypeId: 162,
      searchText: "finance",
      jurisdiction: "irvine",
      bodySlug: "finance-commission",
    };
    expect(parseOnBaseObpaSourceConfig({ ...obpa, agency: "FINANCE" }).agency).toBe("FINANCE");
    expect(parseOnBaseObpaSourceConfig({ ...obpa, agency: "" }).agency).toBeUndefined();
    expect(parseOnBaseObpaSourceConfig(obpa).agency).toBeUndefined();
    expect(() => parseOnBaseObpaSourceConfig({ ...obpa, docTypeId: "162" })).toThrow(/sourceConfig\.docTypeId/);
    expect(() => parseOnBaseObpaSourceConfig({ ...obpa, extra: 1 })).toThrow(/sourceConfig:/);
  });

  it("decodes Provox structural (with optional organizationId & years dedup/sort) and YouTube strictly", () => {
    const provox = {
      agendasuiteCity: "gardengrove",
      body: "council",
      jurisdiction: "gardengrove",
      bodySlug: "council",
      years: [2026, 2020, 2024, 2020],
      organizationId: "1",
    };
    expect(parseProvoxStructuralSourceConfig(provox)).toEqual({
      agendasuiteCity: "gardengrove",
      body: "council",
      jurisdiction: "gardengrove",
      bodySlug: "council",
      years: [2020, 2024, 2026],
    });
    expect(() => parseProvoxStructuralSourceConfig({ ...provox, years: [] })).toThrow(/must be a non-empty array/);
    expect(() => parseProvoxStructuralSourceConfig({ ...provox, years: [2024.5] })).toThrow(/must be an integer/);
    expect(() => parseProvoxStructuralSourceConfig({ ...provox, years: [1899] })).toThrow(/must be in 1900-9999/);
    expect(() => parseProvoxStructuralSourceConfig({ ...provox, years: [10000] })).toThrow(/must be in 1900-9999/);
    expect(() => parseProvoxStructuralSourceConfig({ ...provox, extra: "nope" })).toThrow(/sourceConfig:/);

    expect(parseYoutubeChannelSourceConfig({ channelId: "UC1" })).toEqual({ channelId: "UC1" });
    expect(parseYoutubeChannelSourceConfig({ channelId: "UC1", titlePattern: "" })).toEqual({ channelId: "UC1" });
    expect(parseYoutubeChannelSourceConfig({ channelId: "UC1", titlePattern: "^Council" })).toEqual({
      channelId: "UC1",
      titlePattern: "^Council",
    });
    expect(() => parseYoutubeChannelSourceConfig({ channelId: "UC1", titlePattern: "[" })).toThrow(/sourceConfig\.titlePattern/);
    expect(() => parseYoutubeChannelSourceConfig({ channelId: "UC1", extra: 1 })).toThrow(/sourceConfig:/);
  });
});

describe("Legistar, CivicClerk, PrimeGov, CivicPlus, Destiny, eScribe, Revize decoders", () => {
  it("decodes Legistar, CivicClerk, and PrimeGov strictly", () => {
    const legistar = {
      legistarClient: "costamesa",
      legistarBodyIds: [138],
      jurisdiction: "costa-mesa",
      bodySlug: "council",
    };
    expect(parseLegistarSourceConfig(legistar).minutesMatterTitlePattern).toBeNull();
    expect(parseLegistarSourceConfig({ ...legistar, minutesMatterTitlePattern: "MINUTES" }).minutesMatterTitlePattern).toBeInstanceOf(
      RegExp,
    );
    expect(() => parseLegistarSourceConfig({ ...legistar, extra: 1 })).toThrow(/sourceConfig:/);

    const cc = {
      baseUrl: "https://fv.api.civicclerk.com/v1",
      civicclerkTenant: "fv",
      civicclerkCategoryId: 26,
      jurisdiction: "fountain-valley",
      bodySlug: "council",
    };
    expect(parseCivicClerkSourceConfig(cc)).toEqual({ ...cc, agendaHost: null });
    expect(() => parseCivicClerkSourceConfig({ ...cc, extra: 1 })).toThrow(/sourceConfig:/);

    const pg = {
      baseUrl: "https://sealbeach.primegov.com",
      primegovCommitteeId: 1,
      jurisdiction: "seal-beach",
      bodySlug: "council",
    };
    expect(parsePrimeGovSourceConfig(pg).minutesApprovals).toBeNull();
    expect(parsePrimeGovSourceConfig({ ...pg, primegovLoneMinutesReport: "minutes" }).minutesApprovals).toEqual({
      minutesOtherBodyNames: [],
      loneMinutesReport: LoneMinutesReport.Minutes,
    });
    expect(
      parsePrimeGovSourceConfig({
        ...pg,
        primegovLoneMinutesReport: "cover-memo",
        minutesOtherBodyNames: ["SA"],
      }).minutesApprovals,
    ).toEqual({ minutesOtherBodyNames: ["SA"], loneMinutesReport: LoneMinutesReport.CoverMemo });
    expect(() => parsePrimeGovSourceConfig({ ...pg, minutesOtherBodyNames: ["SA"] })).toThrow(
      "sourceConfig.primegovLoneMinutesReport must be a string, got undefined",
    );
    expect(() => parsePrimeGovSourceConfig({ ...pg, primegovLoneMinutesReport: "bad" })).toThrow(
      "sourceConfig.primegovLoneMinutesReport",
    );
    expect(() => parsePrimeGovSourceConfig({ ...pg, extra: 1 })).toThrow(/sourceConfig:/);
  });

  it("decodes CivicPlus, Destiny, eScribe, and Revize strictly", () => {
    const cp = {
      baseUrl: "https://www.lahabraca.gov",
      agendaCenterCategoryId: 2,
      jurisdiction: "la-habra",
      bodySlug: "council",
    };
    expect(parseCivicPlusAgendaCenterSourceConfig(cp)).toEqual({
      ...cp,
      minutesHost: null,
      lastMeetingDate: null,
      itemsDeferTo: null,
    });
    expect(() => parseCivicPlusAgendaCenterSourceConfig({ ...cp, extra: 1 })).toThrow(/sourceConfig:/);

    const cpa = {
      baseUrl: "https://www.lapalmaca.gov",
      archiveCenterAgendaModuleIds: [165],
      archiveCenterMinutesModuleIds: [163],
      jurisdiction: "la-palma",
      bodySlug: "council",
    };
    expect(parseCivicPlusArchiveCenterSourceConfig(cpa)).toEqual({
      baseUrl: "https://www.lapalmaca.gov",
      agendaModuleIds: [165],
      minutesModuleIds: [163],
      jurisdiction: "la-palma",
      bodySlug: "council",
    });
    expect(() => parseCivicPlusArchiveCenterSourceConfig({ ...cpa, extra: 1 })).toThrow(/sourceConfig:/);

    const destiny = {
      baseUrl: "https://public.destinyhosted.com",
      destinyAgencyId: "29773",
      destinyMeetingType: "CCREG",
      jurisdiction: "cypress",
      bodySlug: "council",
    };
    expect(parseDestinySourceConfig(destiny)).toEqual(destiny);
    expect(() => parseDestinySourceConfig({ ...destiny, extra: 1 })).toThrow(/sourceConfig:/);

    const escribe = {
      baseUrl: "https://pub-yl.escribemeetings.com",
      escribeMeetingTypes: ["Council Meeting"],
      jurisdiction: "yorba-linda",
      bodySlug: "council",
    };
    expect(parseEScribeSourceConfig(escribe)).toEqual(escribe);
    expect(() => parseEScribeSourceConfig({ ...escribe, extra: 1 })).toThrow(/sourceConfig:/);

    const revize = {
      revizeListingUrl: "https://www.stantonca.gov/council.php",
      jurisdiction: "stanton",
      bodySlug: "council",
    };
    expect(parseRevizeSourceConfig(revize)).toEqual(revize);
    expect(() => parseRevizeSourceConfig({ ...revize, extra: 1 })).toThrow(/sourceConfig:/);
  });
});

describe("Laserfiche, AgendaLink, DNN, and WordPress decoders", () => {
  it("decodes both Laserfiche layouts, checks laserficheRecordsDate, and refuses invalid combinations", () => {
    const dated = {
      baseUrl: "https://portal.laserfiche.com/Portal",
      laserficheRepo: "r-0ead2617",
      laserficheLayout: "dated-documents",
      laserficheDocumentFolderIds: [582458],
      laserficheReportFolderId: 582461,
      jurisdiction: "dana-point",
      bodySlug: "council",
    };
    const decodedDated = parseLaserfichePortalSourceConfig({
      ...dated,
      agendaHost: "opencities",
      openCitiesBaseUrl: "https://www.danapoint.org",
      openCitiesMeetingsPath: "/minutes",
      laserficheLastMeetingDate: "2023-10-22",
    });
    expect(decodedDated.layout).toBe(LaserficheLayout.DatedDocuments);
    if (decodedDated.layout === LaserficheLayout.DatedDocuments) {
      expect(decodedDated.agendaHost).toEqual({
        platform: AgendaHost.OpenCities,
        baseUrl: "https://www.danapoint.org",
        meetingsPath: "/minutes",
      });
    }
    expect(laserficheRecordsDate(decodedDated, "2023-10-22")).toBe(true);
    expect(laserficheRecordsDate(decodedDated, "2023-10-23")).toBe(false);
    expect(laserficheRecordsDate(parseLaserfichePortalSourceConfig(dated), "2026-10-12")).toBe(true);

    const folders = {
      baseUrl: "https://ecms.newportbeachca.gov/WEB",
      laserficheRepo: "CNB",
      laserficheLayout: "meeting-folders",
      laserficheMeetingsFolderId: 8604,
      laserficheItemsDeferTo: "legistar_event_id",
      jurisdiction: "newport-beach",
      bodySlug: "council",
    };
    expect(parseLaserfichePortalSourceConfig(folders)).toMatchObject({
      layout: LaserficheLayout.MeetingFolders,
      meetingsFolderId: 8604,
      itemsDeferTo: PlatformKeyType.LegistarEventId,
    });
    expect(() =>
      parseLaserfichePortalSourceConfig({ ...folders, agendaHost: "opencities" }),
    ).toThrow("AGENDA_HOST_UNSUPPORTED: a meeting-folders Laserfiche source reads no agendaHost");
    expect(() => parseLaserfichePortalSourceConfig({ ...dated, extra: 1 })).toThrow(/sourceConfig:/);
  });

  it("decodes AgendaLink, DNN, and WordPress strictly (including fileRootMoves checks)", () => {
    const al = {
      baseUrl: "https://api.agendalink.app",
      agendaLinkSiteUrl: "https://horizon.agendalink.app",
      agendaLinkClient: "breaca",
      agendaLinkFirstYear: 2023,
      meetingTypeNamePrefixes: ["City Council"],
      jurisdiction: "brea",
      bodySlug: "council",
    };
    expect(parseAgendaLinkSourceConfig(al)).toEqual({
      baseUrl: "https://api.agendalink.app",
      siteUrl: "https://horizon.agendalink.app",
      client: "breaca",
      firstYear: 2023,
      boardPrefixes: ["City Council"],
      jurisdiction: "brea",
      bodySlug: "council",
    });
    expect(() => parseAgendaLinkSourceConfig({ ...al, extra: 1 })).toThrow(/sourceConfig:/);

    const dnn = {
      url: "https://villapark.org/Council",
      jurisdiction: "villa-park",
      bodySlug: "council",
    };
    expect(parseDnnDigitalAssetsSourceConfig(dnn)).toEqual({
      pageUrl: "https://villapark.org/Council",
      jurisdiction: "villa-park",
      bodySlug: "council",
    });
    expect(() => parseDnnDigitalAssetsSourceConfig({ ...dnn, extra: 1 })).toThrow(/sourceConfig:/);

    const wp = {
      baseUrl: "https://www.lagunawoods.gov",
      titlePattern: "City Council .* (\\d{4})",
      jurisdiction: "laguna-woods",
      bodySlug: "council",
    };
    expect(parseWordpressYearPagesSourceConfig(wp).fileRootMoves).toEqual([]);
    expect(
      parseWordpressYearPagesSourceConfig({
        ...wp,
        wordpressRetiredFileRoots: ["http://old/"],
        wordpressCurrentFileRoots: ["https://new/"],
      }).fileRootMoves,
    ).toEqual([{ retired: "http://old/", current: "https://new/" }]);
    expect(() =>
      parseWordpressYearPagesSourceConfig({ ...wp, titlePattern: "City Council" }),
    ).toThrow(/WORDPRESS_YEAR_PAGES_CONFIG_INVALID.*no group for the year/);
    expect(() =>
      parseWordpressYearPagesSourceConfig({ ...wp, wordpressRetiredFileRoots: ["http://old/"] }),
    ).toThrow(/WORDPRESS_YEAR_PAGES_CONFIG_INVALID.*without its pair/);
    expect(() =>
      parseWordpressYearPagesSourceConfig({ ...wp, wordpressCurrentFileRoots: ["https://new/"] }),
    ).toThrow(/WORDPRESS_YEAR_PAGES_CONFIG_INVALID.*without its pair/);
    expect(() =>
      parseWordpressYearPagesSourceConfig({
        ...wp,
        wordpressRetiredFileRoots: ["http://a/", "http://b/"],
        wordpressCurrentFileRoots: ["https://a/"],
      }),
    ).toThrow(/WORDPRESS_YEAR_PAGES_CONFIG_INVALID.*2 retired file roots against 1 current ones/);
    expect(() => parseWordpressYearPagesSourceConfig({ ...wp, extra: 1 })).toThrow(/sourceConfig:/);
  });
});

describe("required-field refusals across every SourceType schema", () => {
  const REQUIRED_FIELD_CASES: readonly {
    readonly label: string;
    readonly sourceType: SourceType;
    readonly valid: Readonly<Record<string, unknown>>;
    readonly requiredFields: readonly string[];
  }[] = [
    {
      label: "agendalink_structural",
      sourceType: SourceType.AgendaLinkStructural,
      valid: {
        baseUrl: "https://api.agendalink.app",
        agendaLinkSiteUrl: "https://horizon.agendalink.app",
        agendaLinkClient: "breaca",
        agendaLinkFirstYear: 2023,
        meetingTypeNamePrefixes: ["City Council"],
        jurisdiction: "brea",
        bodySlug: "council",
      },
      requiredFields: [
        "baseUrl",
        "agendaLinkSiteUrl",
        "agendaLinkClient",
        "agendaLinkFirstYear",
        "meetingTypeNamePrefixes",
        "jurisdiction",
        "bodySlug",
      ],
    },
    {
      label: "civicclerk_structural",
      sourceType: SourceType.CivicClerkStructural,
      valid: {
        baseUrl: "https://fv.api.civicclerk.com/v1",
        civicclerkTenant: "fv",
        civicclerkCategoryId: 26,
        jurisdiction: "fountain-valley",
        bodySlug: "council",
      },
      requiredFields: ["baseUrl", "civicclerkTenant", "civicclerkCategoryId", "jurisdiction", "bodySlug"],
    },
    {
      label: "civicplus_archive_structural",
      sourceType: SourceType.CivicplusArchiveStructural,
      valid: {
        baseUrl: "https://www.lapalmaca.gov",
        archiveCenterAgendaModuleIds: [165],
        archiveCenterMinutesModuleIds: [163],
        jurisdiction: "la-palma",
        bodySlug: "council",
      },
      requiredFields: [
        "baseUrl",
        "archiveCenterAgendaModuleIds",
        "archiveCenterMinutesModuleIds",
        "jurisdiction",
        "bodySlug",
      ],
    },
    {
      label: "civicplus_structural",
      sourceType: SourceType.CivicplusStructural,
      valid: {
        baseUrl: "https://www.lahabraca.gov",
        agendaCenterCategoryId: 2,
        jurisdiction: "la-habra",
        bodySlug: "council",
      },
      requiredFields: ["baseUrl", "agendaCenterCategoryId", "jurisdiction", "bodySlug"],
    },
    {
      label: "destiny_structural",
      sourceType: SourceType.DestinyStructural,
      valid: {
        baseUrl: "https://public.destinyhosted.com",
        destinyAgencyId: "29773",
        destinyMeetingType: "CCREG",
        jurisdiction: "cypress",
        bodySlug: "council",
      },
      requiredFields: ["baseUrl", "destinyAgencyId", "destinyMeetingType", "jurisdiction", "bodySlug"],
    },
    {
      label: "dnn_digital_assets_structural",
      sourceType: SourceType.DnnDigitalAssetsStructural,
      valid: { url: "https://villapark.org/Council", jurisdiction: "villa-park", bodySlug: "council" },
      requiredFields: ["url", "jurisdiction", "bodySlug"],
    },
    {
      label: "escribe_structural",
      sourceType: SourceType.EscribeStructural,
      valid: {
        baseUrl: "https://pub-yl.escribemeetings.com",
        escribeMeetingTypes: ["Council Meeting"],
        jurisdiction: "yorba-linda",
        bodySlug: "council",
      },
      requiredFields: ["baseUrl", "escribeMeetingTypes", "jurisdiction", "bodySlug"],
    },
    {
      label: "govaccess_archive_structural",
      sourceType: SourceType.GovaccessArchiveStructural,
      valid: {
        baseUrl: "https://www.costamesaca.gov",
        govAccessYearPagePaths: ["/2020"],
        jurisdiction: "costa-mesa",
        bodySlug: "council",
        granicusSubdomain: "costamesa",
        viewId: 10,
      },
      requiredFields: [
        "baseUrl",
        "govAccessYearPagePaths",
        "jurisdiction",
        "bodySlug",
        "granicusSubdomain",
        "viewId",
      ],
    },
    {
      label: "granicus_structural",
      sourceType: SourceType.GranicusStructural,
      valid: { granicusSubdomain: "irvine", viewId: 68, jurisdiction: "irvine", bodySlug: "council" },
      requiredFields: ["granicusSubdomain", "viewId", "jurisdiction", "bodySlug"],
    },
    {
      label: "laserfiche_portal_structural (dated-documents)",
      sourceType: SourceType.LaserfichePortalStructural,
      valid: {
        baseUrl: "https://portal.laserfiche.com/Portal",
        laserficheRepo: "r-0ead2617",
        laserficheLayout: "dated-documents",
        laserficheDocumentFolderIds: [582458],
        laserficheReportFolderId: 582461,
        jurisdiction: "dana-point",
        bodySlug: "council",
      },
      requiredFields: [
        "baseUrl",
        "laserficheRepo",
        "laserficheLayout",
        "laserficheDocumentFolderIds",
        "laserficheReportFolderId",
        "jurisdiction",
        "bodySlug",
      ],
    },
    {
      label: "laserfiche_portal_structural (meeting-folders)",
      sourceType: SourceType.LaserfichePortalStructural,
      valid: {
        baseUrl: "https://ecms.newportbeachca.gov/WEB",
        laserficheRepo: "CNB",
        laserficheLayout: "meeting-folders",
        laserficheMeetingsFolderId: 8604,
        jurisdiction: "newport-beach",
        bodySlug: "council",
      },
      requiredFields: [
        "baseUrl",
        "laserficheRepo",
        "laserficheLayout",
        "laserficheMeetingsFolderId",
        "jurisdiction",
        "bodySlug",
      ],
    },
    {
      label: "legistar_structural",
      sourceType: SourceType.LegistarStructural,
      valid: {
        legistarClient: "costamesa",
        legistarBodyIds: [138],
        jurisdiction: "costa-mesa",
        bodySlug: "council",
      },
      requiredFields: ["legistarClient", "legistarBodyIds", "jurisdiction", "bodySlug"],
    },
    {
      label: "onbase_obpa",
      sourceType: SourceType.OnbaseObpa,
      valid: {
        baseUrl: "https://records.cityofirvine.org",
        docTypeId: 162,
        searchText: "finance",
        jurisdiction: "irvine",
        bodySlug: "finance-commission",
      },
      requiredFields: ["baseUrl", "docTypeId", "searchText", "jurisdiction", "bodySlug"],
    },
    {
      label: "onbase_structural",
      sourceType: SourceType.OnbaseStructural,
      valid: {
        instanceCode: "",
        baseUrl: "https://dms.missionviejo.gov",
        jurisdiction: "mission-viejo",
        bodySlug: "council",
        meetingTypeNamePrefixes: ["City Council"],
      },
      requiredFields: ["instanceCode", "baseUrl", "jurisdiction", "bodySlug", "meetingTypeNamePrefixes"],
    },
    {
      label: "primegov_structural",
      sourceType: SourceType.PrimeGovStructural,
      valid: {
        baseUrl: "https://sealbeach.primegov.com",
        primegovCommitteeId: 1,
        jurisdiction: "seal-beach",
        bodySlug: "council",
      },
      requiredFields: ["baseUrl", "primegovCommitteeId", "jurisdiction", "bodySlug"],
    },
    {
      label: "provox_structural",
      sourceType: SourceType.ProvoxStructural,
      valid: {
        agendasuiteCity: "gardengrove",
        body: "council",
        jurisdiction: "gardengrove",
        bodySlug: "council",
        years: [2026],
      },
      requiredFields: ["agendasuiteCity", "body", "jurisdiction", "bodySlug", "years"],
    },
    {
      label: "revize_structural",
      sourceType: SourceType.RevizeStructural,
      valid: {
        revizeListingUrl: "https://www.stantonca.gov/council.php",
        jurisdiction: "stanton",
        bodySlug: "council",
      },
      requiredFields: ["revizeListingUrl", "jurisdiction", "bodySlug"],
    },
    {
      label: "wordpress_year_pages_structural",
      sourceType: SourceType.WordpressYearPagesStructural,
      valid: {
        baseUrl: "https://www.lagunawoods.gov",
        titlePattern: "City Council .* (\\d{4})",
        jurisdiction: "laguna-woods",
        bodySlug: "council",
      },
      requiredFields: ["baseUrl", "titlePattern", "jurisdiction", "bodySlug"],
    },
    {
      label: "youtube_channel",
      sourceType: SourceType.YoutubeChannel,
      valid: { channelId: "UC123" },
      requiredFields: ["channelId"],
    },
  ];

  it("covers every SourceType and refuses omitting any required field", () => {
    const covered = new Set(REQUIRED_FIELD_CASES.map((entry) => entry.sourceType));
    expect([...covered].sort()).toEqual(Object.values(SourceType).sort());
    for (const entry of REQUIRED_FIELD_CASES) {
      const decoded = decodeSourceConfig(entry.sourceType, entry.valid);
      expect(Object.keys(decoded).length).toBeGreaterThan(0);
      for (const field of entry.requiredFields) {
        const missing: Record<string, unknown> = { ...entry.valid };
        delete missing[field];
        expect(() => decodeSourceConfig(entry.sourceType, missing), `${entry.label} missing ${field}`).toThrow(
          new RegExp(`sourceConfig\\.${field}`),
        );
      }
    }
  });

  it("refuses at compile time when a decoder drops a newly added optional wire field", () => {
    const withOptionalField = z
      .object({
        baseUrl: z.string(),
        addedOptional: z.string().optional(),
      })
      .strict()
      .readonly();
    type Decoded = RequireExplicitKeys<z.infer<typeof withOptionalField>>;
    type DroppedOptionalAssignable = [{ readonly baseUrl: string }] extends [Decoded] ? true : false;
    type ForwardedUndefinedAssignable = [
      { readonly baseUrl: string; readonly addedOptional: string | undefined },
    ] extends [Decoded]
      ? true
      : false;
    const droppedAccepted: DroppedOptionalAssignable = false;
    const forwardedAccepted: ForwardedUndefinedAssignable = true;
    expect(droppedAccepted).toBe(false);
    expect(forwardedAccepted).toBe(true);
    expect(withOptionalField.parse({ baseUrl: "https://example.org" })).toEqual({
      baseUrl: "https://example.org",
    });
  });
});
