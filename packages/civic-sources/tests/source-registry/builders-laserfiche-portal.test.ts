import { describe, expect, it } from "vitest";

import { LaserficheLayout } from "../../src/clients/laserfiche-portal/layout.js";
import { MeetingPlatform, PlatformKeyType } from "@councilalerts/shared";
import { LoneMinutesReport } from "../../src/parsers/meeting/minutes-by-date.js";
import { laserfichePortalStructuralSource, reconciliationActions } from "../../src/source-registry/builders/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";

const BODY = {
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

const DANA_POINT = {
  ...BODY,
  jurisdiction: "dana-point",
  baseUrl: "https://portal.laserfiche.com/Portal",
  repo: "r-0ead2617",
  layout: LaserficheLayout.DatedDocuments,
  documentFolderIds: [582458, 586280, 594383],
  reportFolderId: 582461,
} as const;

const NEWPORT_BEACH = {
  ...BODY,
  jurisdiction: "newport-beach",
  baseUrl: "https://ecms.newportbeachca.gov/WEB",
  repo: "CNB",
  layout: LaserficheLayout.MeetingFolders,
  meetingsFolderId: 8604,
} as const;

describe("laserfichePortalStructuralSource", () => {
  it("builds the watcher, its config naming the root, repository, layout and folders, and the extraction actions", () => {
    expect(laserfichePortalStructuralSource(DANA_POINT)).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "dana-point-council-laserfiche-portal",
      sourceType: "laserfiche_portal_structural",
      sourceConfig: {
        baseUrl: "https://portal.laserfiche.com/Portal",
        laserficheRepo: "r-0ead2617",
        laserficheLayout: "dated-documents",
        laserficheDocumentFolderIds: [582458, 586280, 594383],
        laserficheReportFolderId: 582461,
        jurisdiction: "dana-point",
        bodySlug: "council",
      },
      pollIntervalMinutes: 240,
      actions: [
        { type: "ingest_meeting", config: { platform: MeetingPlatform.LaserfichePortal, jurisdiction: "dana-point" } },
        { type: "extract_pdf", config: { source: "attachments", category: "dana-point.council.attachment" } },
        { type: "extract_pdf", config: { source: "agenda", category: "dana-point.council.agenda" } },
        { type: "extract_pdf", config: { source: "minutes", category: "dana-point.council.minutes" } },
        ...reconciliationActions("dana-point", "council"),
      ],
      bodyName: "City Council",
      platform: MeetingPlatform.LaserfichePortal,
      viewId: null,
      bodyType: "council",
    });
  });

  it("names a meeting-folder layout's folder of year folders instead of the dated layout's folders", () => {
    const source = laserfichePortalStructuralSource(NEWPORT_BEACH);
    expect([source.watcherName, source.sourceConfig]).toEqual([
      "newport-beach-council-laserfiche-portal",
      {
        baseUrl: "https://ecms.newportbeachca.gov/WEB",
        laserficheRepo: "CNB",
        laserficheLayout: "meeting-folders",
        laserficheMeetingsFolderId: 8604,
        jurisdiction: "newport-beach",
        bodySlug: "council",
      },
    ]);
  });

  it("writes a dated layout's OpenCities agenda host", () => {
    const host = { baseUrl: "https://www.danapoint.org", meetingsPath: "/City-Government/City-Council/Meetings-Agendas-Minutes/Minutes-and-Agenda" };
    const source = laserfichePortalStructuralSource({ ...DANA_POINT, agendaHost: host });
    expect([
      source.sourceConfig["agendaHost"],
      source.sourceConfig["openCitiesBaseUrl"],
      source.sourceConfig["openCitiesMeetingsPath"],
    ]).toEqual(["opencities", host.baseUrl, host.meetingsPath]);
  });

  it("writes a repository's last meeting date", () => {
    const source = laserfichePortalStructuralSource({ ...DANA_POINT, lastMeetingDate: "2023-10-22" });
    expect(source.sourceConfig.laserficheLastMeetingDate).toBe("2023-10-22");
  });

  it("writes the source a repository defers a meeting's items to", () => {
    const source = laserfichePortalStructuralSource({ ...NEWPORT_BEACH, itemsDeferTo: PlatformKeyType.LegistarEventId });
    expect(source.sourceConfig["laserficheItemsDeferTo"]).toBe("legistar_event_id");
  });

  it("turns on the minutes-approval join only when the body declares it", () => {
    const approvals = { minutesOtherBodyNames: ["PC", "Planning Commission"], loneMinutesReport: LoneMinutesReport.CoverMemo };
    const declared = laserfichePortalStructuralSource({ ...DANA_POINT, minutesApprovals: approvals });
    expect([declared.sourceConfig["minutesApprovalLoneReport"], declared.sourceConfig["minutesOtherBodyNames"]]).toEqual([
      "cover-memo",
      ["PC", "Planning Commission"],
    ]);
    expect("minutesApprovalLoneReport" in laserfichePortalStructuralSource(DANA_POINT).sourceConfig).toBe(false);
  });
});
