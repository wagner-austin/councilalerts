import type { RegisteredMeetingSource } from "../types/flood-control.js";
import type { RegisteredWatcherSeed } from "../types/shapes.js";
import { CALIFORNIA_PUBLIC_POOL_TENANT_ID } from "../types/structural-parsers.js";
import {
  reconciliationActions,
} from "../builders/index.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";

export const IRVINE_ONBASE_BASE_URL: string = "https://records.cityofirvine.org";

export const IRVINE_GRANICUS = {
  jurisdiction: "irvine",
  granicusSubdomain: "irvine",
} as const;

export const IRVINE_ONBASE_COMMITTEE = {
  jurisdiction: "irvine",
  baseUrl: IRVINE_ONBASE_BASE_URL,
  bodyType: "committee",
} as const;

export function irvineOnbaseObpa(args: {
  readonly body: string;
  readonly docTypeId: number;
  readonly searchText: string;
  readonly category: string;
  readonly suffix: string;
  readonly watcherBodySegment?: string;
}): RegisteredWatcherSeed {
  const segment = args.watcherBodySegment ?? args.body;
  return {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: `irvine-${segment}-obpa-${args.suffix}`,
    sourceType: SourceType.OnbaseObpa,
    sourceConfig: {
      baseUrl: IRVINE_ONBASE_BASE_URL,
      bodySlug: args.body,

      docTypeId: args.docTypeId,
      searchText: args.searchText,
      jurisdiction: "irvine",
    },
    pollIntervalMinutes: 360,

    bootstrapMaxAgeDays: null,
    actions: [
      { type: "extract_pdf", config: { category: args.category } },
    ],
  };
}

export function irvineOnbaseStructural(args: {
  readonly body: string;
  readonly bodyName: string;
  readonly bodyType: string;
  readonly instanceCode: string;
  readonly meetingTypeNamePrefixes: readonly string[];
  readonly pollInterval: number;
}): RegisteredMeetingSource {
  return {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: `irvine-${args.body}-${MeetingPlatform.Onbase}`,
    sourceType: SourceType.OnbaseStructural,
    sourceConfig: {
      baseUrl: IRVINE_ONBASE_BASE_URL,
      bodySlug: args.body,
      instanceCode: args.instanceCode,
      jurisdiction: "irvine",
      meetingTypeNamePrefixes: args.meetingTypeNamePrefixes,
    },
    pollIntervalMinutes: args.pollInterval,
    actions: [
      { type: "ingest_meeting", config: { platform: "onbase", jurisdiction: "irvine" } },
      { type: "extract_pdf", config: { source: "minutes", category: `irvine.${args.body}.minutes` } },
      { type: "extract_pdf", config: { source: "agenda", category: `irvine.${args.body}.attachment` } },

      { type: "extract_pdf", config: { source: "attachments", category: `irvine.${args.body}.attachment` } },
      ...reconciliationActions("irvine", args.body),
    ],
    bodyName: args.bodyName,
    platform: MeetingPlatform.Onbase,
    viewId: null,
    bodyType: args.bodyType,
  };
}
