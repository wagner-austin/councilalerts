import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";

export interface RevizeSourceArgs extends StructuralSourceArgs {

  readonly revizeListingUrl: string;

  readonly minutesApprovals?: MinutesApprovalSource;
}

export function revizeStructuralSource(args: RevizeSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Revize,
    sourceType: SourceType.RevizeStructural,
    sourceConfig: {
      revizeListingUrl: args.revizeListingUrl,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
    },
  });
}
