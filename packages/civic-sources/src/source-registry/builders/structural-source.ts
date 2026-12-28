import type { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { IngestionTier } from "../types/ingestion-tier.js";
import type { RegisteredMeetingSource } from "../types/flood-control.js";
import type { RegisteredWatcherAction, RegisteredWatcherSeed } from "../types/shapes.js";
import { CALIFORNIA_PUBLIC_POOL_TENANT_ID } from "../types/structural-parsers.js";
import { meetingSourceActions, reconciliationActions } from "./reconciliation.js";

export interface StructuralSourceArgs {

  readonly jurisdiction: string;

  readonly body: string;

  readonly bodyName: string;

  readonly bodyType: string;

  readonly pollIntervalMinutes: number;

  readonly ingestionTier?: IngestionTier;
}

export type StructuralStep = "attachments" | "agenda" | "minutes" | "reconciliation";

export interface StructuralPlatform {

  readonly platform: MeetingPlatform;

  readonly sourceType: SourceType;

  readonly sourceConfig: RegisteredWatcherSeed["sourceConfig"];

  readonly steps?: readonly StructuralStep[];

  readonly agendaDocType?: "attachment" | undefined;

  readonly viewId?: number;
}

export function structuralMeetingSource(args: StructuralSourceArgs, frame: StructuralPlatform): RegisteredMeetingSource {
  const { platform, sourceType, sourceConfig, viewId = null, agendaDocType = "agenda" } = frame;
  const steps = frame.steps ?? ["attachments", "agenda", "minutes", "reconciliation"];
  const extract = (source: string, docType: string): RegisteredWatcherAction => ({
    type: "extract_pdf",
    config: { source, category: `${args.jurisdiction}.${args.body}.${docType}` },
  });
  const actionsOf: Readonly<Record<StructuralStep, readonly RegisteredWatcherAction[]>> = {
    attachments: [extract("attachments", "attachment")],
    agenda: [extract("agenda", agendaDocType)],
    minutes: [extract("minutes", "minutes")],
    reconciliation: reconciliationActions(args.jurisdiction, args.body),
  };
  return {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName: `${args.jurisdiction}-${args.body}-${platform}`,
    sourceType,
    sourceConfig,
    pollIntervalMinutes: args.pollIntervalMinutes,
    actions: meetingSourceActions(platform, args.jurisdiction, steps.flatMap((step) => actionsOf[step]), args.ingestionTier),
    bodyName: args.bodyName,
    platform,
    viewId,
    bodyType: args.bodyType,
  };
}
