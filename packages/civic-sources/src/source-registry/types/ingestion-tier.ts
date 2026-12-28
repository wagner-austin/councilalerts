import { OC_CITY_JURISDICTIONS } from "../oc-city-councils/cities.js";
import type { RegisteredBody } from "./body.js";

export type IngestionTier = "schedule" | "full";

export function listIngestionTierViolations(
  body: RegisteredBody,
): readonly string[] {
  if (body.ingestionTier === "full") {
    return Object.freeze([]);
  }
  const key = `${body.jurisdiction}.${body.body}`;
  const violations: string[] = [];

  if (
    body.body === "council" &&
    OC_CITY_JURISDICTIONS.includes(body.jurisdiction)
  ) {
    violations.push(
      `INGESTION_TIER_OC_COUNCIL_MUST_BE_FULL: ${key}: Orange County city councils ` +
        `must declare ingestionTier "full", not "schedule".`,
    );
  }
  if (body.categories.length > 0) {
    violations.push(
      `INGESTION_TIER_SCHEDULE_HAS_CATEGORIES: ${key}: schedule-tier body must declare ` +
        `no categories (found ${String(body.categories.length)}).`,
    );
  }
  if (body.documentSources !== undefined) {
    violations.push(
      `INGESTION_TIER_SCHEDULE_HAS_DOCUMENT_SOURCES: ${key}: schedule-tier body must ` +
        `not declare documentSources.`,
    );
  }
  if (body.minutesSource !== undefined) {
    violations.push(
      `INGESTION_TIER_SCHEDULE_HAS_MINUTES_SOURCE: ${key}: schedule-tier body must ` +
        `not declare minutesSource.`,
    );
  }
  if (body.archiveFloorDate !== undefined) {
    violations.push(
      `INGESTION_TIER_SCHEDULE_HAS_ARCHIVE_FLOOR: ${key}: schedule-tier body must ` +
        `not declare archiveFloorDate.`,
    );
  }
  if (body.closedSessionMinutesWithheld !== undefined) {
    violations.push(
      `INGESTION_TIER_SCHEDULE_HAS_CLOSED_SESSION_MINUTES: ${key}: schedule-tier body ` +
        `must not declare closedSessionMinutesWithheld.`,
    );
  }
  if (body.specialMinutesOnlyWhenReceived !== undefined) {
    violations.push(
      `INGESTION_TIER_SCHEDULE_HAS_SPECIAL_MINUTES: ${key}: schedule-tier body must ` +
        `not declare specialMinutesOnlyWhenReceived.`,
    );
  }
  for (const source of body.meetingSources ?? []) {
    const isSingleIngest =
      source.actions.length === 1 &&
      source.actions.every((action) => action.type === "ingest_meeting");
    if (!isSingleIngest) {
      const actionTypes = source.actions.map((action) => action.type).join(", ");
      const found = actionTypes === "" ? "(none)" : actionTypes;
      violations.push(
        `INGESTION_TIER_SCHEDULE_ACTIONS_INVALID: ${key}: watcher "${source.watcherName}" ` +
          `must declare exactly one ingest_meeting action at schedule tier (found: ${found}).`,
      );
    }
  }

  return Object.freeze(violations);
}

export function assertIngestionTier(body: RegisteredBody): void {
  const violations = listIngestionTierViolations(body);
  if (violations.length > 0) {
    throw new Error(`assertIngestionTier: ${violations.join("\n")}`);
  }
}
