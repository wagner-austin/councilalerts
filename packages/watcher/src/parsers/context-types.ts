import type {
  ExtractClient,
  IngestionTier,
  SourceObservation,
} from "@councilalerts/civic-sources";
import type { HttpClient } from "@councilalerts/shared";

export interface ProcessParserDeps {

  readonly httpClient: HttpClient;

  readonly wafFiles: Pick<ExtractClient, "fetchWafFile">;

  readonly nowMs: () => number;
}

export interface ScheduledHorizon {
  readonly today: string;
  readonly through: string;
}

export interface ParserContext extends ProcessParserDeps {

  readonly getKnownPlatformKeys: (
    jurisdiction: string,
    bodySlug: string,
    observed: SourceObservation,
  ) => Promise<ReadonlySet<string>>;

  readonly getPlatformKeysAwaitingMinutes: (
    jurisdiction: string,
    bodySlug: string,
  ) => Promise<ReadonlySet<string>>;

  readonly getHeldMinutesUrls: (
    jurisdiction: string,
    bodySlug: string,
  ) => Promise<ReadonlyMap<string, string>>;

  readonly getHeldRecordingUrls: (
    jurisdiction: string,
    bodySlug: string,
  ) => Promise<ReadonlyMap<string, string>>;

  readonly recordingCountDue: () => Promise<boolean>;

  readonly getWholeRenderRefusals: (urls: readonly string[]) => Promise<ReadonlySet<string>>;

  readonly archiveFloorDate: string | null;

  readonly scheduledHorizon: ScheduledHorizon | null;

  readonly ingestionTier: IngestionTier | null;

  readonly reportObservedListingKeys: (keys: ReadonlySet<string>) => void;
}

