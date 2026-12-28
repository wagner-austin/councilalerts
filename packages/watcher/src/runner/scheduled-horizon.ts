import {
  SOURCE_REGISTRY,
  type IngestionTier,
  type RegisteredBody,
} from "@councilalerts/civic-sources";
import {
  lockPrimaryElectionForBodyBySlug,
  retireScheduledMeetings,
  withTenantTransaction,
  type DbPool,
  type RetireScheduledMeetingsResult,
} from "@councilalerts/db";
import {
  createStructuredLogger,
  JURISDICTION_TIME_ZONES,
  PUBLISHED_JURISDICTIONS,
  requireJurisdictionTimeZone,
  requireNonEmptyString,
  type JurisdictionTimeZone,
  type PublishedJurisdiction,
} from "@councilalerts/shared";
import type { ScheduledHorizon } from "../parsers/registry.js";

export const SCHEDULED_HORIZON_DAYS = 30;

const MS_PER_DAY = 86_400_000;

const log = createStructuredLogger("watcher");

export interface ScheduledBodyBinding {
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly ingestionTier: IngestionTier;
  readonly horizon: ScheduledHorizon;
}

function formatCalendarDateInTimeZone(nowMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(nowMs));
}

function addCalendarDays(isoDate: string, days: number): string {
  const shifted = Date.parse(`${isoDate}T00:00:00Z`) + days * MS_PER_DAY;
  return new Date(shifted).toISOString().slice(0, 10);
}

function findRegisteredMeetingBody(
  registry: readonly RegisteredBody[],
  watcherName: string,
): RegisteredBody | null {
  for (const body of registry) {
    for (const source of body.meetingSources ?? []) {
      if (source.watcherName === watcherName) {
        return body;
      }
    }
  }
  return null;
}

export function resolveScheduledBodyBinding(
  watcherName: string,
  nowMs: number,
  registry: readonly RegisteredBody[] = SOURCE_REGISTRY,
  publishedJurisdictions: readonly PublishedJurisdiction[] = PUBLISHED_JURISDICTIONS,
  jurisdictionTimeZones: readonly JurisdictionTimeZone[] = JURISDICTION_TIME_ZONES,
): ScheduledBodyBinding | null {
  const matchedBody = findRegisteredMeetingBody(registry, watcherName);
  if (matchedBody === null) {
    return null;
  }
  const jurisdiction = requireNonEmptyString(
    matchedBody.jurisdiction,
    `SOURCE_REGISTRY[${watcherName}].jurisdiction`,
  );
  const bodySlug = requireNonEmptyString(
    matchedBody.body,
    `SOURCE_REGISTRY[${watcherName}].body`,
  );
  const isPublished = publishedJurisdictions.some(
    (entry) => entry.jurisdiction === jurisdiction,
  );
  if (!isPublished && matchedBody.ingestionTier !== "schedule") {
    return null;
  }
  const timeZone = requireJurisdictionTimeZone(
    jurisdiction,
    jurisdictionTimeZones,
  );
  const today = formatCalendarDateInTimeZone(nowMs, timeZone);
  const through = addCalendarDays(today, SCHEDULED_HORIZON_DAYS);
  return Object.freeze({
    jurisdiction,
    bodySlug,
    ingestionTier: matchedBody.ingestionTier,
    horizon: Object.freeze({ today, through }),
  });
}

export async function retireScheduledForBody(
  pool: DbPool,
  tenantId: string,
  watcherName: string,
  binding: ScheduledBodyBinding,
  observedListingKeys: ReadonlySet<string> | null,
): Promise<RetireScheduledMeetingsResult> {
  const result = await withTenantTransaction(pool, tenantId, async (txClient) => {
    await lockPrimaryElectionForBodyBySlug(
      txClient,
      tenantId,
      binding.jurisdiction,
      binding.bodySlug,
    );
    return await retireScheduledMeetings(txClient, {
      tenantId,
      jurisdiction: binding.jurisdiction,
      bodySlug: binding.bodySlug,
      localToday: binding.horizon.today,
      observedListingKeys,
    });
  });
  if (!result.ok) {
    throw new Error(
      `runWatcher(${watcherName}): retireScheduledMeetings for ${binding.jurisdiction}.${binding.bodySlug} failed: ${result.error}`,
    );
  }
  if (result.value.retiredCount > 0) {
    const summary = result.value.retired
      .map((r) => `#${String(r.originalMeetingId)}(${r.date}:${r.reason})`)
      .join(", ");
    log(
      "info",
      `runWatcher(${watcherName}): retired ${String(result.value.retiredCount)} scheduled placeholder(s) for ${binding.jurisdiction}.${binding.bodySlug}: ${summary}`,
    );
  }
  return result.value;
}
