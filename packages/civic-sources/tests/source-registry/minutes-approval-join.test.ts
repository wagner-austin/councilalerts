import { describe, expect, it } from "vitest";

import { destinyStructuralSource, escribeStructuralSource, primegovStructuralSource } from "../../src/source-registry/builders/index.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import { LoneMinutesReport } from "../../src/parsers/meeting/minutes-by-date.js";

const UNJOINED = ["irvine"];

const COUNCIL = { body: "council", bodyName: "City Council", bodyType: "council", pollIntervalMinutes: 240 } as const;

describe("the approved-minutes join across the Orange County councils", () => {
  const councils = SOURCE_REGISTRY.filter(
    (b) => b.body === "council" && b.ingestionTier === "full",
  );

  it("is declared by a source of every council but Irvine", () => {
    const unjoined = councils
      .filter((b) => !(b.meetingSources ?? []).some((s) => "minutesApprovalLoneReport" in s.sourceConfig))
      .map((b) => b.jurisdiction);
    expect(unjoined.sort()).toEqual(UNJOINED);
    expect(councils.length - unjoined.length).toBe(33);
  });
});

describe("the builders that gained the declaration", () => {
  const approvals = { minutesOtherBodyNames: ["Successor Agency"], loneMinutesReport: LoneMinutesReport.CoverMemo };

  it("writes an eScribe council's declaration, and nothing without one", () => {
    const args = { ...COUNCIL, jurisdiction: "yorba-linda", escribeTenant: "yorbalinda", escribeMeetingTypes: ["Council Meeting"] };
    const bare = {
      baseUrl: "https://pub-yorbalinda.escribemeetings.com",
      escribeMeetingTypes: ["Council Meeting"],
      jurisdiction: "yorba-linda",
      bodySlug: "council",
    };
    expect(escribeStructuralSource({ ...args, minutesApprovals: approvals }).sourceConfig).toEqual({
      ...bare,
      minutesApprovalLoneReport: "cover-memo",
      minutesOtherBodyNames: ["Successor Agency"],
    });
    expect(escribeStructuralSource(args).sourceConfig).toEqual(bare);
  });

  it("writes a Destiny council's declaration, and nothing without one", () => {
    const args = { ...COUNCIL, jurisdiction: "cypress", destinyAgencyId: "29773", destinyMeetingType: "CCREG" };
    const bare = {
      baseUrl: "https://public.destinyhosted.com",
      destinyAgencyId: "29773",
      destinyMeetingType: "CCREG",
      jurisdiction: "cypress",
      bodySlug: "council",
    };
    expect(destinyStructuralSource({ ...args, minutesApprovals: approvals }).sourceConfig).toEqual({
      ...bare,
      minutesApprovalLoneReport: "cover-memo",
      minutesOtherBodyNames: ["Successor Agency"],
    });
    expect(destinyStructuralSource(args).sourceConfig).toEqual(bare);
  });

  it("gives a PrimeGov council's database join the lone-report meaning its parser reads", () => {
    for (const loneMinutesReport of [LoneMinutesReport.Minutes, LoneMinutesReport.CoverMemo]) {
      const config = primegovStructuralSource({
        ...COUNCIL,
        jurisdiction: "seal-beach",
        primegovTenant: "sealbeach",
        primegovCommitteeId: 1,
        minutesOtherBodyNames: [],
        loneMinutesReport,
      }).sourceConfig;
      expect([config["primegovLoneMinutesReport"], config["minutesApprovalLoneReport"]]).toEqual([loneMinutesReport, loneMinutesReport]);
    }
  });
});
