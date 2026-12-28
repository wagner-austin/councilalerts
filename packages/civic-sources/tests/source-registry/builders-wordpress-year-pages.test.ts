import { describe, expect, it } from "vitest";

import { MeetingPlatform } from "@councilalerts/shared";
import { reconciliationActions, wordpressYearPagesStructuralSource } from "../../src/source-registry/builders/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";

const ARGS = {
  jurisdiction: "laguna-woods",
  baseUrl: "https://www.lagunawoods.gov",
  titlePattern: "^City Council Agendas(?: & Minutes)? (\\d{4})$",
  fileRootMoves: [
    { retired: "http://www.lagunawoodscity.org//images/lagunawoodscity/", current: "https://www.lagunawoods.gov/documents/" },
  ],
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

describe("wordpressYearPagesStructuralSource", () => {
  it("builds the watcher, its config with the moves as two lists, and the extraction actions", () => {
    expect(wordpressYearPagesStructuralSource(ARGS)).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "laguna-woods-council-wordpress-year-pages",
      sourceType: "wordpress_year_pages_structural",
      sourceConfig: {
        baseUrl: "https://www.lagunawoods.gov",
        titlePattern: "^City Council Agendas(?: & Minutes)? (\\d{4})$",
        wordpressRetiredFileRoots: ["http://www.lagunawoodscity.org//images/lagunawoodscity/"],
        wordpressCurrentFileRoots: ["https://www.lagunawoods.gov/documents/"],
        jurisdiction: "laguna-woods",
        bodySlug: "council",
      },
      pollIntervalMinutes: 240,
      actions: [
        { type: "ingest_meeting", config: { platform: MeetingPlatform.WordpressYearPages, jurisdiction: "laguna-woods" } },
        { type: "extract_pdf", config: { source: "attachments", category: "laguna-woods.council.attachment" } },
        { type: "extract_pdf", config: { source: "agenda", category: "laguna-woods.council.agenda" } },
        { type: "extract_pdf", config: { source: "minutes", category: "laguna-woods.council.minutes" } },

        ...reconciliationActions("laguna-woods", "council"),
      ],
      bodyName: "City Council",
      platform: MeetingPlatform.WordpressYearPages,
      viewId: null,
      bodyType: "council",
    });
  });

  it("omits both lists for a site with no moves", () => {
    const source = wordpressYearPagesStructuralSource({ ...ARGS, fileRootMoves: [] });
    expect(Object.keys(source.sourceConfig)).toEqual(["baseUrl", "titlePattern", "jurisdiction", "bodySlug"]);
  });
});
