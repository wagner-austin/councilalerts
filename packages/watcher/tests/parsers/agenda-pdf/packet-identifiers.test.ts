import { describe, expect, it } from "vitest";

import { identifiersOf, splitBookmarkTitle } from "../../../src/parsers/agenda-pdf/packet-join.js";

describe("identifiersOf", () => {
  it("reads a printed title's identifiers with their hyphens dropped, and no word with a short number", () => {

    expect(splitBookmarkTitle("A-027-2020").identifiers).toEqual(new Set(["a0272020"]));
    expect(identifiersOf("Acceptance of Final Parcel Map No. PM-2018-184 for the property")).toEqual(new Set(["pm2018184"]));
    expect(identifiersOf("Planned Unit Development No. PUD-128-12(A)")).toEqual(new Set(["pud12812"]));
    expect(identifiersOf("City Project No. CP1316000/Federal Project No. CRAL 5328 (088)")).toEqual(new Set(["cp1316000"]));

    expect(identifiersOf("COVID-19 update for Fiscal Year 2020-21, Item A")).toEqual(new Set());
    expect(identifiersOf("— —")).toEqual(new Set());
  });

  it("reads a state bill's number written in one run as an identifier, as Fountain Valley's 2022-05-17 item 1", () => {
    expect(identifiersOf("the Fiscal Year 2022/23 Project List for SB-1 Funds")).toEqual(new Set(["sb1"]));
    expect(splitBookmarkTitle("SB1 Resolution Adoption").identifiers).toEqual(new Set(["sb1"]));

    expect(identifiersOf("Support for AB 1234")).toEqual(new Set());
  });
});
