import { describe, expect, it } from "vitest";

import { MeetingPlatform } from "@councilalerts/shared";
import { agendaLinkStructuralSource, reconciliationActions } from "../../src/source-registry/builders/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import { LoneMinutesReport } from "../../src/parsers/meeting/minutes-by-date.js";

const ARGS = {
  jurisdiction: "brea",
  client: "breaca",
  firstYear: 2023,
  boardPrefixes: ["City Council"],
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

describe("agendaLinkStructuralSource", () => {
  it("carries declared approval semantics to the watcher and enables Brea's observed attachment layout", () => {
    const minutesApprovals = { minutesOtherBodyNames: ["Planning Commission"], loneMinutesReport: LoneMinutesReport.CoverMemo };
    const source = agendaLinkStructuralSource({ ...ARGS, minutesApprovals });
    expect(source.sourceConfig).toMatchObject({
      minutesApprovalLoneReport: "cover-memo",
      minutesOtherBodyNames: ["Planning Commission"],
    });
    const brea = SOURCE_REGISTRY.find((body) => body.jurisdiction === "brea" && body.body === "council")?.meetingSources?.find((source) => source.sourceType === "agendalink_structural");
    expect(brea?.sourceConfig["minutesApprovalLoneReport"]).toBe("cover-memo");
  });
  it("builds the watcher, its config naming the API, site, client, first year and boards, and the extraction actions", () => {
    expect(agendaLinkStructuralSource(ARGS)).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "brea-council-agendalink",
      sourceType: "agendalink_structural",
      sourceConfig: {
        baseUrl: "https://api.agendalink.app",
        agendaLinkSiteUrl: "https://horizon.agendalink.app",
        agendaLinkClient: "breaca",
        agendaLinkFirstYear: 2023,
        meetingTypeNamePrefixes: ["City Council"],
        jurisdiction: "brea",
        bodySlug: "council",
      },
      pollIntervalMinutes: 240,
      actions: [
        { type: "ingest_meeting", config: { platform: MeetingPlatform.AgendaLink, jurisdiction: "brea" } },
        { type: "extract_pdf", config: { source: "attachments", category: "brea.council.attachment" } },
        { type: "extract_pdf", config: { source: "agenda", category: "brea.council.agenda" } },
        { type: "extract_pdf", config: { source: "minutes", category: "brea.council.minutes" } },
        ...reconciliationActions("brea", "council"),
      ],
      bodyName: "City Council",
      platform: MeetingPlatform.AgendaLink,
      viewId: null,
      bodyType: "council",
    });
  });
});
