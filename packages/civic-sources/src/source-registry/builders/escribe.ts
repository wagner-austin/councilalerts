import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { buildEScribeBase } from "../../clients/escribe/urls.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";

export interface EScribeSourceArgs extends StructuralSourceArgs {

  readonly escribeTenant: string;

  readonly escribeMeetingTypes: readonly string[];

  readonly minutesApprovals?: MinutesApprovalSource;
}

export function escribeStructuralSource(args: EScribeSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Escribe,
    sourceType: SourceType.EscribeStructural,
    sourceConfig: {
      baseUrl: buildEScribeBase(args.escribeTenant),
      escribeMeetingTypes: [...args.escribeMeetingTypes],
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
    },
  });
}
