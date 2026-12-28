import type { MeetingPlatform } from "@councilalerts/shared";
import type { IngestionTier } from "../types/ingestion-tier.js";
import type { RegisteredWatcherAction } from "../types/shapes.js";

export function meetingSourceActions(
  platform: MeetingPlatform,
  jurisdiction: string,
  fullActions: readonly RegisteredWatcherAction[],
  ingestionTier: IngestionTier = "full",
): readonly RegisteredWatcherAction[] {
  const ingest: RegisteredWatcherAction = {
    type: "ingest_meeting",
    config: { platform, jurisdiction },
  };
  return ingestionTier === "schedule" ? [ingest] : [ingest, ...fullActions];
}

export const REDRIVE_MAX_REOPENS_PER_RUN: string = "25";

export function reconciliationActions(
  jurisdiction: string,
  body: string,
): readonly RegisteredWatcherAction[] {
  const scope = { bodySlug: body, jurisdiction };
  return [
    { type: "link_meeting_documents", config: scope },
    {
      type: "redrive_stranded_attachments",
      config: { ...scope, maxReopensPerRun: REDRIVE_MAX_REOPENS_PER_RUN },
    },
    ...transcriptionActions(jurisdiction, body),
  ];
}

export function transcriptionActions(
  jurisdiction: string,
  body: string,
): readonly RegisteredWatcherAction[] {
  const scope = { bodySlug: body, jurisdiction };
  return [
    { type: "transcribe_meeting", config: scope },
    { type: "redrive_failed_transcriptions", config: scope },
  ];
}
