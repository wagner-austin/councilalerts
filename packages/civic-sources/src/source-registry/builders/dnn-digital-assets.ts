import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";

export interface DnnDigitalAssetsSourceArgs extends StructuralSourceArgs {

  readonly pageUrl: string;

  readonly minutesApprovals?: MinutesApprovalSource;
}

export function dnnDigitalAssetsStructuralSource(args: DnnDigitalAssetsSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.DnnDigitalAssets,
    sourceType: SourceType.DnnDigitalAssetsStructural,
    sourceConfig: {
      url: args.pageUrl,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
    },
  });
}
