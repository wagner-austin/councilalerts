import { describe, expect, it } from "vitest";
import { AgendaHost, MinutesOwner } from "../../src/index.js";
import { decodeLaserficheLayout, LaserficheLayout } from "../../src/clients/laserfiche-portal/layout.js";
import {
  decodeAgendaCenterAgendaHost,
  decodeMinutesApprovalSource,
  decodeMinutesHost,
  decodeOpenCitiesAgendaHost,
  decodeOptionalGranicusViewRef,
  type LaserficheMinutesHost,
} from "../../src/source-configs/index.js";

const SAN_CLEMENTE = {
  agendaHost: "civicplus-agendacenter",
  agendaCenterBaseUrl: "https://www.sanclemente.gov",
  agendaCenterCategoryId: 13,
};

const DANA_POINT = {
  agendaHost: "opencities",
  openCitiesBaseUrl: "https://www.danapoint.org",
  openCitiesMeetingsPath: "/City-Government/City-Council/Meetings-Agendas-Minutes/Minutes-and-Agenda",
};

const LAGUNA_NIGUEL = {
  minutesHost: "laserfiche-portal",
  laserficheBaseUrl: "https://portal.laserfiche.com",
  laserficheRepo: "r-7144d39a",
  laserficheDocumentFolderIds: [2468842],
};

const LASERFICHE_HOST: LaserficheMinutesHost = {
  owner: MinutesOwner.Listing,
  baseUrl: "https://portal.laserfiche.com",
  repo: "r-7144d39a",
  documentFolderIds: [2468842],
};

describe("decodeAgendaCenterAgendaHost", () => {
  it("returns null when agendaHost is omitted and decodes a declared CivicPlus host", () => {
    expect(decodeAgendaCenterAgendaHost({}, "Legistar")).toBeNull();
    expect(decodeAgendaCenterAgendaHost(SAN_CLEMENTE, "Legistar")).toEqual({
      platform: AgendaHost.CivicPlusAgendaCenter,
      baseUrl: "https://www.sanclemente.gov",
      categoryId: 13,
    });
  });

  it("refuses unknown, unsupported, or incomplete hosts", () => {
    expect(() => decodeAgendaCenterAgendaHost({ ...SAN_CLEMENTE, agendaHost: "questys" }, "Legistar")).toThrow(
      'AGENDA_HOST_UNKNOWN: sourceConfig.agendaHost is "questys"; the hosts are "civicplus-agendacenter", "opencities"',
    );
    expect(() => decodeAgendaCenterAgendaHost({ ...SAN_CLEMENTE, agendaHost: "opencities" }, "CivicClerk")).toThrow(
      'AGENDA_HOST_UNSUPPORTED: a CivicClerk source reads agendaHost "civicplus-agendacenter", not "opencities"',
    );
    expect(() =>
      decodeAgendaCenterAgendaHost({ agendaHost: "civicplus-agendacenter", agendaCenterCategoryId: 13 }, "Legistar"),
    ).toThrow("sourceConfig.agendaCenterBaseUrl");
    expect(() =>
      decodeAgendaCenterAgendaHost(
        { agendaHost: "civicplus-agendacenter", agendaCenterBaseUrl: "https://www.sanclemente.gov" },
        "Legistar",
      ),
    ).toThrow("sourceConfig.agendaCenterCategoryId");
    expect(() => decodeAgendaCenterAgendaHost({ ...SAN_CLEMENTE, agendaCenterCategoryId: "13" }, "Legistar")).toThrow(
      "sourceConfig.agendaCenterCategoryId",
    );
  });
});

describe("decodeOpenCitiesAgendaHost", () => {
  it("returns null when absent and decodes an OpenCities host", () => {
    expect(decodeOpenCitiesAgendaHost({})).toBeNull();
    expect(decodeOpenCitiesAgendaHost(DANA_POINT)).toEqual({
      platform: AgendaHost.OpenCities,
      baseUrl: "https://www.danapoint.org",
      meetingsPath: "/City-Government/City-Council/Meetings-Agendas-Minutes/Minutes-and-Agenda",
    });
  });

  it("refuses unsupported or incomplete OpenCities hosts", () => {
    expect(() => decodeOpenCitiesAgendaHost({ ...DANA_POINT, agendaHost: "civicplus-agendacenter" })).toThrow(
      'AGENDA_HOST_UNSUPPORTED: a Laserfiche portal source reads agendaHost "opencities", not "civicplus-agendacenter"',
    );
    expect(() =>
      decodeOpenCitiesAgendaHost({ agendaHost: "opencities", openCitiesMeetingsPath: "/p" }),
    ).toThrow("sourceConfig.openCitiesBaseUrl");
    expect(() =>
      decodeOpenCitiesAgendaHost({ agendaHost: "opencities", openCitiesBaseUrl: "https://www.danapoint.org" }),
    ).toThrow("sourceConfig.openCitiesMeetingsPath");
  });
});

describe("decodeMinutesHost", () => {
  it("returns null when omitted and decodes default and explicit owners", () => {
    expect(decodeMinutesHost({})).toBeNull();
    expect(decodeMinutesHost(LAGUNA_NIGUEL)).toEqual(LASERFICHE_HOST);
    expect(decodeMinutesHost({ ...LAGUNA_NIGUEL, minutesOwner: "host" })).toEqual({
      ...LASERFICHE_HOST,
      owner: MinutesOwner.Host,
    });
    expect(decodeMinutesHost({ ...LAGUNA_NIGUEL, minutesOwner: "listing" })).toEqual(LASERFICHE_HOST);
  });

  it("refuses unknown host, bad owner, or missing binding fields", () => {
    expect(() => decodeMinutesHost({ ...LAGUNA_NIGUEL, minutesHost: "granicus" })).toThrow(
      'MINUTES_HOST_UNKNOWN: sourceConfig.minutesHost is "granicus"; the only host is "laserfiche-portal"',
    );
    expect(() => decodeMinutesHost({ ...LAGUNA_NIGUEL, minutesOwner: "granicus" })).toThrow("sourceConfig.minutesOwner");
    expect(() => decodeMinutesHost({ ...LAGUNA_NIGUEL, minutesOwner: true })).toThrow("minutesOwner");
    expect(() =>
      decodeMinutesHost({ minutesHost: "laserfiche-portal", laserficheRepo: "r", laserficheDocumentFolderIds: [1] }),
    ).toThrow("sourceConfig.laserficheBaseUrl");
    expect(() =>
      decodeMinutesHost({ minutesHost: "laserfiche-portal", laserficheBaseUrl: "https://p", laserficheDocumentFolderIds: [1] }),
    ).toThrow("sourceConfig.laserficheRepo");
    expect(() =>
      decodeMinutesHost({ minutesHost: "laserfiche-portal", laserficheBaseUrl: "https://p", laserficheRepo: "r" }),
    ).toThrow("sourceConfig.laserficheDocumentFolderIds");
    expect(() => decodeMinutesHost({ ...LAGUNA_NIGUEL, laserficheDocumentFolderIds: [] })).toThrow(
      "sourceConfig.laserficheDocumentFolderIds",
    );
  });
});

describe("decodeMinutesApprovalSource", () => {
  const FIELD = "minutesApprovalLoneReport" as const;

  it("decodes with and without other bodies' names, and returns null when another reader's field is declared", () => {
    expect(decodeMinutesApprovalSource({ [FIELD]: "minutes" }, FIELD)).toEqual({
      minutesOtherBodyNames: [],
      loneMinutesReport: "minutes",
    });
    expect(
      decodeMinutesApprovalSource({ [FIELD]: "cover-memo", minutesOtherBodyNames: ["Successor Agency"] }, FIELD),
    ).toEqual({ minutesOtherBodyNames: ["Successor Agency"], loneMinutesReport: "cover-memo" });
    expect(decodeMinutesApprovalSource({ jurisdiction: "tustin" }, FIELD)).toBeNull();
    expect(
      decodeMinutesApprovalSource({ primegovLoneMinutesReport: "minutes", minutesOtherBodyNames: ["Housing"] }, FIELD),
    ).toBeNull();
  });

  it("refuses undeclared lone-report, unknown value, or empty other-body list", () => {
    expect(() => decodeMinutesApprovalSource({ minutesOtherBodyNames: ["Housing"] }, FIELD)).toThrow(
      "MINUTES_APPROVALS_UNDECLARED: sourceConfig.minutesOtherBodyNames is declared without granicusLoneMinutesReport or primegovLoneMinutesReport or minutesApprovalLoneReport, one of which turns a minutes-approval join on",
    );
    expect(() => decodeMinutesApprovalSource({ [FIELD]: "attachment" }, FIELD)).toThrow(`sourceConfig.${FIELD}`);
    expect(() => decodeMinutesApprovalSource({ [FIELD]: "minutes", minutesOtherBodyNames: [] }, FIELD)).toThrow(
      "minutesOtherBodyNames",
    );
  });
});

describe("decodeOptionalGranicusViewRef", () => {
  it("extracts subdomain and positive integer viewId when present and returns null otherwise", () => {
    expect(decodeOptionalGranicusViewRef({ granicusSubdomain: "irvine", viewId: 68, extra: true })).toEqual({
      granicusSubdomain: "irvine",
      viewId: 68,
    });
    expect(decodeOptionalGranicusViewRef({})).toBeNull();
    expect(decodeOptionalGranicusViewRef({ granicusSubdomain: "", viewId: 68 })).toBeNull();
    expect(decodeOptionalGranicusViewRef({ granicusSubdomain: "irvine", viewId: 0 })).toBeNull();
    expect(decodeOptionalGranicusViewRef({ granicusSubdomain: "irvine", viewId: "68" })).toBeNull();
  });
});

describe("decodeLaserficheLayout", () => {
  it("decodes both layouts and refuses missing, non-string, or unknown values", () => {
    expect(decodeLaserficheLayout({ laserficheLayout: "dated-documents" })).toBe(LaserficheLayout.DatedDocuments);
    expect(decodeLaserficheLayout({ laserficheLayout: "meeting-folders" })).toBe(LaserficheLayout.MeetingFolders);
    expect(() => decodeLaserficheLayout({})).toThrow("sourceConfig.laserficheLayout");
    expect(() => decodeLaserficheLayout({ laserficheLayout: 42 })).toThrow("sourceConfig.laserficheLayout");
    expect(() => decodeLaserficheLayout({ laserficheLayout: "by-year" })).toThrow("LASERFICHE_LAYOUT_UNKNOWN");
  });
});
