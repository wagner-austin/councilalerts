import type { SourceType } from "@councilalerts/shared";

export interface RegisteredCategory {

  readonly docType: string;

  readonly description: string;
}

export interface RegisteredWatcherAction {

  readonly type: string;

  readonly config: Readonly<Record<string, string>>;
}

export interface RegisteredWatcherSeed {

  readonly tenantId: string;

  readonly watcherName: string;

  readonly sourceType: SourceType;

  readonly sourceConfig: Readonly<
    Record<
      string,
      string | number | readonly number[] | readonly string[]
    >
  >;

  readonly pollIntervalMinutes: number;

  readonly actions: readonly RegisteredWatcherAction[];

  readonly bootstrapMaxAgeDays?: number | null;

  readonly dispatchMaxPerRun?: number | null;
}
