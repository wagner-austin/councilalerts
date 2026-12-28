import type { SourceObservation } from "@councilalerts/civic-sources";
import type {
  DecodeErr,
  DecodeOk,
  JobStatus,
  PaginatedQueryResult,
} from "@councilalerts/shared";
import type { RunFailureClass } from "../runner/failure-class.js";
import type {
  WatcherAction,
  WatcherConfig,
  WatcherRun,
} from "../types.js";

export interface WatcherClient {
  readonly updateConfig: (params: {
    readonly id: number;
    readonly enabled?: boolean;
    readonly pollIntervalMinutes?: number;
    readonly actions?: readonly WatcherAction[];
    readonly bootstrapMaxAgeDays?: number | null;
    readonly dispatchMaxPerRun?: number | null;
  }) => Promise<DecodeOk<WatcherConfig | undefined> | DecodeErr>;
  readonly deleteConfig: (params: {
    readonly id: number;
  }) => Promise<DecodeOk<boolean> | DecodeErr>;
  readonly listConfigs: (params: {
    readonly offset: number;
    readonly limit: number;
    readonly name?: string;
  }) => Promise<DecodeOk<PaginatedQueryResult<WatcherConfig>> | DecodeErr>;
  readonly getConfig: (params: {
    readonly id?: number;
    readonly name?: string;
  }) => Promise<DecodeOk<WatcherConfig | undefined> | DecodeErr>;
  readonly getSeenKeys: (params: {
    readonly watcherId: number;
  }) => Promise<DecodeOk<ReadonlySet<string>> | DecodeErr>;
  readonly hasSeenHistory: (params: {
    readonly watcherId: number;
  }) => Promise<DecodeOk<boolean> | DecodeErr>;
  readonly markSeen: (params: {
    readonly watcherId: number;
    readonly itemKey: string;
    readonly itemTitle: string;
    readonly meetingId: number | null;
  }) => Promise<DecodeOk<void> | DecodeErr>;
  readonly deferRetry: (params: {
    readonly watcherId: number;
    readonly itemKey: string;
    readonly itemTitle: string;
    readonly meetingId: number | null;
  }) => Promise<DecodeOk<void> | DecodeErr>;
  readonly claimRun: (params: {
    readonly watcherId: number;
    readonly minIntervalMinutes: number;
    readonly targetedPlatformKeys?: readonly string[];
  }) => Promise<DecodeOk<WatcherRun | null> | DecodeErr>;
  readonly completeRun: (params: {
    readonly runId: number;
    readonly status: JobStatus.Completed | JobStatus.Failed;
    readonly itemsFound: number;
    readonly itemsSucceeded: number;
    readonly itemsTerminallyFailed: number;
    readonly itemsSkipped: number;
    readonly itemsPending: number;
    readonly errorMessage?: string;
    readonly sourceObservation?: SourceObservation;
    readonly failureClass?: RunFailureClass;
  }) => Promise<DecodeOk<WatcherRun> | DecodeErr>;
  readonly getRun: (params: {
    readonly runId: number;
  }) => Promise<DecodeOk<WatcherRun | undefined> | DecodeErr>;
  readonly listRuns: (params: {
    readonly watcherId: number;
    readonly offset: number;
    readonly limit: number;
  }) => Promise<DecodeOk<PaginatedQueryResult<WatcherRun>> | DecodeErr>;
}
