import { SCORECARD_FLOOR_DATE } from "../../source-registry/types/archive-floor.js";
import type { MinutesDeclaration, MinutesSource, RegisteredBody } from "../types/body.js";
import type { RegisteredMeetingSource } from "../types/flood-control.js";
import type { RegisteredWatcherSeed } from "../types/shapes.js";

export const COUNCIL_DOC_TYPE_DESCRIPTIONS = {
  agenda: "agenda",
  minutes: "minutes",
  attachment: "agenda-item attachment (staff reports and exhibits)",
  "staff-report": "staff report (an agenda-item attachment the platform labels a staff report)",
  transcript: "meeting transcript",
} as const;

export const COUNCIL_DOC_TYPES = ["agenda", "minutes", "attachment", "staff-report", "transcript"] as const;

export interface CityCouncilArgs {

  readonly jurisdiction: string;

  readonly cityName: string;

  readonly notes: string;

  readonly meetingSource: RegisteredMeetingSource;

  readonly additionalMeetingSources?: readonly RegisteredMeetingSource[];

  readonly documentSources?: readonly RegisteredWatcherSeed[];

  readonly closedSessionMinutesWithheld?: MinutesDeclaration;

  readonly specialMinutesOnlyWhenReceived?: MinutesDeclaration;

  readonly minutesSource?: MinutesSource;
  /** :attr:`RegisteredBody.scorecardExceptions`, when the council declares any. */
}

function requireCouncilSource(
  jurisdiction: string,
  source: RegisteredMeetingSource,
): RegisteredMeetingSource {
  const config = source.sourceConfig;
  if (config["jurisdiction"] !== jurisdiction || config["bodySlug"] !== "council") {
    throw new Error(
      `COUNCIL_SOURCE_MISMATCH: ${source.watcherName} is bound to ` +
        `${JSON.stringify(config["jurisdiction"])}.${JSON.stringify(config["bodySlug"])}, ` +
        `not ${jurisdiction}.council`,
    );
  }
  if (source.bootstrapMaxAgeDays !== undefined) {
    throw new Error(
      `COUNCIL_WINDOW_DECLARED: ${source.watcherName} declares bootstrapMaxAgeDays ` +
        `${String(source.bootstrapMaxAgeDays)}; a council reads its whole archive, ` +
        `which cityCouncilBody declares`,
    );
  }
  if (
    source.actions.length === 1 &&
    source.actions.every((action) => action.type === "ingest_meeting")
  ) {
    throw new Error(
      `COUNCIL_SOURCE_SCHEDULE_ONLY: ${source.watcherName} declares only ingest_meeting; ` +
        `cityCouncilBody requires full-tier meeting sources`,
    );
  }
  return { ...source, bootstrapMaxAgeDays: null };
}

export function cityCouncilBody(args: CityCouncilArgs): RegisteredBody {
  const additional =
    args.additionalMeetingSources === undefined ? [] : args.additionalMeetingSources;
  const meetingSources = [args.meetingSource, ...additional].map((source) =>
    requireCouncilSource(args.jurisdiction, source),
  );
  const categories = COUNCIL_DOC_TYPES.map((docType) => ({
    docType,
    description: `${args.cityName} City Council ${COUNCIL_DOC_TYPE_DESCRIPTIONS[docType]}`,
  }));
  const body: RegisteredBody = {
    jurisdiction: args.jurisdiction,
    body: "council",
    notes: args.notes,
    ingestionTier: "full",
    categories,
    meetingSources,
    archiveFloorDate: SCORECARD_FLOOR_DATE,
  };
  const withDocuments: RegisteredBody =
    args.documentSources === undefined ? body : { ...body, documentSources: args.documentSources };
  const withClosed: RegisteredBody =
    args.closedSessionMinutesWithheld === undefined
      ? withDocuments
      : { ...withDocuments, closedSessionMinutesWithheld: args.closedSessionMinutesWithheld };
  const withSpecial: RegisteredBody =
    args.specialMinutesOnlyWhenReceived === undefined
      ? withClosed
      : { ...withClosed, specialMinutesOnlyWhenReceived: args.specialMinutesOnlyWhenReceived };
  const withOwner: RegisteredBody =
    args.minutesSource === undefined ? withSpecial : { ...withSpecial, minutesSource: args.minutesSource };
  return withOwner;
}
