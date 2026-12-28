import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { buildDestinyBase } from "../../clients/destiny/urls.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";

export interface DestinySourceArgs extends StructuralSourceArgs {

  readonly destinyAgencyId: string;

  readonly destinyMeetingType: string;

  readonly agendaDocType?: "attachment";

  readonly minutesApprovals?: MinutesApprovalSource;
}

export function destinyStructuralSource(args: DestinySourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Destiny,
    sourceType: SourceType.DestinyStructural,
    sourceConfig: {
      baseUrl: buildDestinyBase(),
      destinyAgencyId: args.destinyAgencyId,
      destinyMeetingType: args.destinyMeetingType,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
    },
    steps: ["attachments", "agenda", "reconciliation"],
    agendaDocType: args.agendaDocType,
  });
}
