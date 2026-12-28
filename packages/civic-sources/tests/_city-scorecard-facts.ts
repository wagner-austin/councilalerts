import { SOURCE_REGISTRY } from "../src/index.js";
import type {
  CityScorecardFacts,
  RegisteredBody,
  ScorecardKeySet,
  ScorecardListing,
  ScorecardMeasure,
} from "../src/index.js";
import type { ScorecardCheck } from "../src/city-scorecard-measures.js";

export const HEALTHY: CityScorecardFacts = Object.freeze({
  tenantId: "00000000-0000-0000-0000-000000000001",
  jurisdiction: "tustin",
  bodySlug: "council",
  platform: "granicus",
  meetingsSinceFloor: 200,
  listings: Object.freeze([
    Object.freeze({
      watcher: "tustin-council-granicus",
      sourceType: "granicus_structural",
      listed: 200,
      recordings: Object.freeze({ count: 175, unheld: Object.freeze([]), countedAt: "2026-10-02T05:00:00.000Z", fresh: true }),
    }),
  ]),
  heldByKeyTypes: Object.freeze([
    Object.freeze({ keyTypes: Object.freeze(["granicus_clip_id"]), meetings: 20 }),
    Object.freeze({ keyTypes: Object.freeze(["granicus_clip_id", "granicus_event_id"]), meetings: 180 }),
  ]),
  meetingsPast: 180,
  unitemizedDates: Object.freeze([]),
  unagendaedDates: Object.freeze([]),
  minutesEligible: 170,
  minutesMissing: Object.freeze([]),
  minutesItems: Object.freeze([]),
  attachmentsHeld: 2000,
  attachmentsUnindexed: Object.freeze([]),
  attachmentsNotTheirFile: Object.freeze([]),
  staffReportsHeld: 500,
  staffReportsUnindexed: Object.freeze([]),
  watchersEnabled: 2,
  watchersFresh: 2,
  lastCompletedAt: "2026-10-02T05:00:00.000Z",
  meetingsInventoried: 180,
  documentsUnplaced: 0,
  unplacedDates: Object.freeze([]),
  meetingsRecorded: 175,
  untranscribed: Object.freeze([]),
  pastByYear: Object.freeze([28, 26, 22, 23, 21, 22, 17]),
});

export function listingOf(watcher: string, sourceType: string, listed: number | null): ScorecardListing {
  return Object.freeze({ watcher, sourceType, listed, recordings: null });
}

export function keySetOf(keyTypes: readonly string[], meetings: number): ScorecardKeySet {
  return Object.freeze({ keyTypes: Object.freeze([...keyTypes]), meetings });
}

export function checkOf(checks: readonly ScorecardCheck[], measure: ScorecardMeasure): ScorecardCheck {
  const found = checks.find((check) => check.measure === measure);
  if (found === undefined) throw new Error(`no ${measure} check`);
  return found;
}

export const GRADED_REGISTRY: readonly RegisteredBody[] = Object.freeze(
  SOURCE_REGISTRY.map((body) =>
    body.jurisdiction === "tustin" && body.body === "council" ? Object.freeze({ ...body, scorecardExceptions: [] }) : body,
  ),
);

export function tustinCouncil(): RegisteredBody {
  const tustin = GRADED_REGISTRY.find((body) => body.jurisdiction === "tustin" && body.body === "council");
  if (tustin === undefined) throw new Error("tustin council is not registered");
  return tustin;
}

export function seeded(seed: number): (bound: number) => number {
  let state = seed >>> 0;
  return (bound: number): number => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state % bound;
  };
}

export function weeklyDates(count: number): readonly string[] {
  const start = Date.parse("2021-01-04T00:00:00.000Z");
  return Object.freeze(
    Array.from({ length: count }, (_, week) => new Date(start + week * 7 * 86_400_000).toISOString().slice(0, 10)),
  );
}
