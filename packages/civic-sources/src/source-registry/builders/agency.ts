import type { IngestionTier } from "../types/ingestion-tier.js";
import type { RegisteredBody } from "../types/body.js";
import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { assertIngestionTier } from "../types/ingestion-tier.js";
import { COUNCIL_DOC_TYPE_DESCRIPTIONS } from "./council.js";

export const AGENCY_DOC_TYPES = ["agenda", "minutes", "attachment"] as const;

export interface AgencyBodyArgs<T extends IngestionTier = IngestionTier> {

  readonly jurisdiction: string;

  readonly body: string;

  readonly bodyLabel: string;

  readonly notes: string;

  readonly ingestionTier: T;

  readonly meetingSource: (ingestionTier: T) => RegisteredMeetingSource;
}

export function agencyBody<T extends IngestionTier>(
  args: AgencyBodyArgs<T>,
): RegisteredBody {
  const source = args.meetingSource(args.ingestionTier);
  const config = source.sourceConfig;
  if (config["jurisdiction"] !== args.jurisdiction || config["bodySlug"] !== args.body) {
    throw new Error(
      `AGENCY_SOURCE_MISMATCH: ${source.watcherName} is bound to ` +
        `${JSON.stringify(config["jurisdiction"])}.${JSON.stringify(config["bodySlug"])}, ` +
        `not ${args.jurisdiction}.${args.body}`,
    );
  }
  if (
    args.ingestionTier === "full" &&
    source.actions.length === 1 &&
    source.actions.every((action) => action.type === "ingest_meeting")
  ) {
    throw new Error(
      `AGENCY_SOURCE_TIER_MISMATCH: ${source.watcherName} declares only ingest_meeting ` +
        `for full-tier body ${args.jurisdiction}.${args.body}; forward the tier argument to the platform builder`,
    );
  }
  const categories =
    args.ingestionTier === "schedule"
      ? []
      : AGENCY_DOC_TYPES.map((docType) => ({
        docType,
        description: `${args.bodyLabel} ${COUNCIL_DOC_TYPE_DESCRIPTIONS[docType]}`,
      }));
  const built: RegisteredBody = {
    jurisdiction: args.jurisdiction,
    body: args.body,
    notes: args.notes,
    ingestionTier: args.ingestionTier,
    categories,
    meetingSources: [source],
  };
  assertIngestionTier(built);
  return built;
}
