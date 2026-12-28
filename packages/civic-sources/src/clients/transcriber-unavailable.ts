import { encodePlatformKey, type PlatformKey } from "@councilalerts/shared";

import type { MeetingType } from "../parsers/meeting/meeting-type.js";
import type { MediaUnavailableReason } from "./media-unavailable.js";

export interface SubmitUnavailableRecordingParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly platformKeys: readonly PlatformKey[];

  readonly audioUrl: string;

  readonly title: string;

  readonly date: string;

  readonly meetingType: MeetingType;

  readonly watcherRunId: number | null;

  readonly reason: MediaUnavailableReason;

  readonly message: string;

  readonly sourcesChecked: string;
}

export function buildUnavailableJobUrl(baseUrl: string, params: SubmitUnavailableRecordingParams): string {
  const url = new URL("/jobs/unavailable", baseUrl);
  url.searchParams.set("tenant_id", params.tenantId);
  url.searchParams.set("jurisdiction", params.jurisdiction);
  url.searchParams.set("body_slug", params.bodySlug);
  url.searchParams.set("audio_url", params.audioUrl);
  url.searchParams.set("title", params.title);
  url.searchParams.set("date", params.date);
  url.searchParams.set("meeting_type", params.meetingType);
  url.searchParams.set("platform_keys", JSON.stringify(params.platformKeys.map(encodePlatformKey)));
  url.searchParams.set("kind", params.reason);
  url.searchParams.set("message", params.message);
  url.searchParams.set("sources_checked", params.sourcesChecked);
  if (params.watcherRunId !== null) {
    url.searchParams.set("watcher_run_id", String(params.watcherRunId));
  }
  return url.toString();
}
