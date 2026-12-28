import type { PlatformKeyType } from "@councilalerts/shared";

import type {
  RegisteredMeetingSource,
} from "./flood-control.js";
import type { IngestionTier } from "./ingestion-tier.js";
import type {
  RegisteredCategory,
  RegisteredWatcherSeed,
} from "./shapes.js";

export interface RegisteredBody {

  readonly jurisdiction: string;

  readonly body: string;

  readonly notes: string;

  readonly ingestionTier: IngestionTier;

  readonly categories: readonly RegisteredCategory[];

  readonly meetingSources?: readonly RegisteredMeetingSource[];

  readonly documentSources?: readonly RegisteredWatcherSeed[];

  readonly dissolvedOn?: string;

  readonly unpolledBecause?: string;

  readonly archiveFloorDate?: string;

  readonly closedSessionMinutesWithheld?: MinutesDeclaration;

  readonly specialMinutesOnlyWhenReceived?: MinutesDeclaration;

  readonly minutesSource?: MinutesSource;
  /**
   * The rows the city scorecard may not hold against the body, each with
   * the page that shows the city never published what the measure asks
   * (``city-scorecard-exceptions.ts``).
   *
   * Every measure passes only when every row it examines meets it or is
   * named here, and an entry naming no row its measure misses fails that
   * measure, so an exception cannot outlive the gap it explained.
   * ``tests/city-scorecard-exceptions.test.ts`` holds each entry to its
   * shape. Omitted for a body with none.
   */
}

export interface MinutesDeclaration {

  readonly evidence: string;
}

export interface MinutesSource {

  readonly watcherName: string;

  readonly keyType: PlatformKeyType;

  readonly evidence: string;
}
