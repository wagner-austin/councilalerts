import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { buildCivicClerkApiBase } from "../../clients/civicclerk/urls.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import { agendaCenterAgendaHostSourceConfig, type AgendaCenterAgendaHostArgs } from "./agenda-host.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";

export interface CivicClerkSourceArgs extends StructuralSourceArgs {

  readonly civicclerkTenant: string;

  readonly civicclerkCategoryId: number;

  readonly minutesApprovals?: MinutesApprovalSource;

  readonly agendaHost?: AgendaCenterAgendaHostArgs;
}

export function civicclerkStructuralSource(args: CivicClerkSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.CivicClerk,
    sourceType: SourceType.CivicClerkStructural,
    sourceConfig: {
      baseUrl: buildCivicClerkApiBase(args.civicclerkTenant),
      civicclerkTenant: args.civicclerkTenant,
      civicclerkCategoryId: args.civicclerkCategoryId,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
      ...agendaCenterAgendaHostSourceConfig(args.agendaHost),
    },
  });
}
