import type {
  DbPool,
  WatcherConfig,
} from "@councilalerts/db";
import type {
  ExtractClient,
  ParsedMeeting,
  RegisteredBody,
  TranscriberClient,
} from "@councilalerts/civic-sources";
import type { HttpClient, JurisdictionTimeZone } from "@councilalerts/shared";
import type {
  ParsedItem,
} from "../../parsers/registry.js";

export interface ActionClock {

  readonly nowMs: () => number;

  readonly sleep: (ms: number) => Promise<void>;

  readonly pollTimeoutMs?: number;

  readonly queuedWaitMs?: number;

  readonly pollIntervalMs?: number;
}

export interface ActionContext {

  readonly httpClient: HttpClient;

  readonly extractClient: ExtractClient;

  readonly transcribeClient: TranscriberClient;

  readonly clock: ActionClock;

  readonly pool: DbPool;

  readonly sourceRegistry: readonly RegisteredBody[];

  readonly jurisdictionTimeZones: readonly JurisdictionTimeZone[];
}

export interface ItemsActionInput {

  readonly watcher: WatcherConfig;

  readonly items: readonly ParsedItem[];

  readonly actionConfig: Record<string, unknown>;

  readonly watcherRunId: number;

  readonly priority: number;
}

export interface MeetingsActionInput {

  readonly watcher: WatcherConfig;

  readonly meetings: readonly ParsedMeeting[];

  readonly tenantId: string;

  readonly actionConfig: Record<string, unknown>;

  readonly watcherRunId: number;

  readonly priority: number;

  readonly protectedNoticeUrlsByGroup?: ReadonlyMap<string, ReadonlySet<string>>;

  readonly listedNotices?: readonly ParsedMeeting[];
}
