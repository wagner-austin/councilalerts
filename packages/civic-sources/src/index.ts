export const SCORECARD_RUN_FRESH_HOURS: number = 48;
import { SOURCE_REGISTRY as _SOURCE_REGISTRY } from "./source-registry/index.js";

export function scorecardJurisdictions(): readonly string[] {
  return [
    ...new Set(
      _SOURCE_REGISTRY
        .filter((body) => body.ingestionTier === "full")
        .map((body) => body.jurisdiction),
    ),
  ];
}
export * from "./index/clients-internal.js";
export * from "./index/clients-meeting.js";
export * from "./index/clients-meeting-council-portals.js";
export * from "./index/documents.js";
export * from "./index/parsers.js";
