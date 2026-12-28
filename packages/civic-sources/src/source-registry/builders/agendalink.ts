import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";

const AGENDALINK_API_URL = "https://api.agendalink.app";

const AGENDALINK_SITE_URL = "https://horizon.agendalink.app";

export interface AgendaLinkSourceArgs extends StructuralSourceArgs {

  readonly client: string;

  readonly firstYear: number;

  readonly boardPrefixes: readonly string[];

  readonly minutesApprovals?: MinutesApprovalSource;
}

export function agendaLinkStructuralSource(args: AgendaLinkSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.AgendaLink,
    sourceType: SourceType.AgendaLinkStructural,
    sourceConfig: {
      baseUrl: AGENDALINK_API_URL,
      agendaLinkSiteUrl: AGENDALINK_SITE_URL,
      agendaLinkClient: args.client,
      agendaLinkFirstYear: args.firstYear,
      meetingTypeNamePrefixes: [...args.boardPrefixes],
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
    },
  });
}
