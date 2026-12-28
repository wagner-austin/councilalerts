import type { RegisteredBody } from "./types/body.js";
import { CALIFORNIA_PUBLIC_POOL_TENANT_ID } from "./types/structural-parsers.js";
import { SCORECARD_FLOOR_DATE } from "./types/archive-floor.js";
import { reconciliationActions, transcriptionActions } from "./builders/index.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import { LoneMinutesReport } from "../parsers/meeting/minutes-by-date.js";

export const GARDENGROVE_BODIES: readonly RegisteredBody[] = [
  {
    jurisdiction: "gardengrove",
    ingestionTier: "full",
    body: "council",
    notes:
      "Garden Grove City Council — agendas, minutes, attachments, staff reports (Provox iCompass via agendasuite.org/iip/gardengrove) and transcripts from GGTV3 YouTube.",
    categories: [
      {
        docType: "agenda",
        description: "Garden Grove City Council meeting agenda PDF",
      },
      {
        docType: "minutes",
        description: "Garden Grove City Council minutes PDF",
      },
      {
        docType: "attachment",
        description:
          "Garden Grove City Council agenda-item attachment",
      },
      {
        docType: "staff-report",
        description:
          "Garden Grove City Council staff report PDF",
      },
      {
        docType: "transcript",
        description:
          "Garden Grove City Council meeting transcript",
      },
    ],
    archiveFloorDate: SCORECARD_FLOOR_DATE,
    meetingSources: [
      {
        tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
        watcherName: "gardengrove-council-provox-icompass",
        sourceType: SourceType.ProvoxStructural,
        sourceConfig: {
          body: "council",
          years: [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027] as const,
          bodySlug: "council",
          jurisdiction: "gardengrove",
          organizationId: "1",
          agendasuiteCity: "gardengrove",
          minutesApprovalLoneReport: LoneMinutesReport.CoverMemo,
        },
        pollIntervalMinutes: 60,
        actions: [
          { type: "ingest_meeting", config: { platform: "provox-icompass", jurisdiction: "gardengrove" } },
          { type: "extract_pdf", config: { source: "attachments", category: "gardengrove.council.attachment" } },
          { type: "extract_pdf", config: { source: "minutes", category: "gardengrove.council.minutes" } },
          { type: "extract_pdf", config: { source: "agenda", category: "gardengrove.council.agenda" } },
          ...reconciliationActions("gardengrove", "council"),
        ],
        bodyName: "City Council",
        platform: MeetingPlatform.ProvoxIcompass,
        viewId: null,
        bodyType: "council",
      },
    ],
    documentSources: [
      {
        tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
        watcherName: "gardengrove-council-youtube",
        sourceType: SourceType.YoutubeChannel,
        sourceConfig: {
          channelId: "UC7uVcQH53_uuktoJ924Gdvg",
        },
        pollIntervalMinutes: 360,
        actions: transcriptionActions("gardengrove", "council"),
      },
    ],
  },
] as const satisfies readonly RegisteredBody[];
