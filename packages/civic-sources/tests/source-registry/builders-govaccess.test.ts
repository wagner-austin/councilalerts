import { describe, expect, it } from "vitest";

import { govAccessArchiveSource } from "../../src/source-registry/builders/index.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";

const ARGS = {
  jurisdiction: "costa-mesa",
  siteBaseUrl: "https://www.costamesaca.gov",
  yearPagePaths: ["/government/mayor-city-council/archived-agendas-videos-and-minutes/2020-agendas-videos-minutes"],
  granicusSubdomain: "costamesa",
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
  viewId: 10,
} as const;

describe("govAccessArchiveSource", () => {
  it("names the view, and the title pattern only when one is given", () => {

    expect(govAccessArchiveSource(ARGS).sourceConfig).toStrictEqual({
      baseUrl: "https://www.costamesaca.gov",
      govAccessYearPagePaths: [...ARGS.yearPagePaths],
      jurisdiction: "costa-mesa",
      bodySlug: "council",
      granicusSubdomain: "costamesa",
      viewId: 10,
    });
    expect(govAccessArchiveSource({ ...ARGS, titlePattern: "city council" }).sourceConfig["titlePattern"]).toBe("city council");
  });

  it("gives Costa Mesa's council the view 10 its recordings play from, narrowed to the council's clips", () => {
    const source = SOURCE_REGISTRY.find((body) => body.jurisdiction === "costa-mesa" && body.body === "council")
      ?.meetingSources?.find((candidate) => candidate.sourceType === "govaccess_archive_structural");
    expect(source?.sourceConfig["viewId"]).toBe(10);
    expect(source?.sourceConfig["titlePattern"]).toBe("city council");
  });
});
