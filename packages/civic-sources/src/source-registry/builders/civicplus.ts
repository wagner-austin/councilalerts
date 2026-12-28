import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import type { PlatformKeyType } from "@councilalerts/shared";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";
import { minutesHostSourceConfig, type LaserficheMinutesHostArgs } from "./minutes-host.js";

export interface CivicPlusAgendaCenterSourceArgs extends StructuralSourceArgs {

  readonly siteBaseUrl: string;

  readonly agendaCenterCategoryId: number;

  readonly minutesHost?: LaserficheMinutesHostArgs;

  readonly minutesApprovals?: MinutesApprovalSource;

  readonly lastMeetingDate?: string;

  readonly itemsDeferTo?: PlatformKeyType;
}

export function civicplusAgendaCenterSource(args: CivicPlusAgendaCenterSourceArgs): RegisteredMeetingSource {
  const minutesHost = minutesHostSourceConfig(args.minutesHost);
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Civicplus,
    sourceType: SourceType.CivicplusStructural,
    sourceConfig: {
      baseUrl: args.siteBaseUrl,
      agendaCenterCategoryId: args.agendaCenterCategoryId,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesHost,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
      ...(args.lastMeetingDate === undefined ? {} : { agendaCenterLastMeetingDate: args.lastMeetingDate }),
      ...(args.itemsDeferTo === undefined ? {} : { agendaCenterItemsDeferTo: args.itemsDeferTo }),
    },
  });
}

export interface CivicPlusArchiveCenterSourceArgs extends StructuralSourceArgs {

  readonly siteBaseUrl: string;

  readonly agendaModuleIds: readonly number[];

  readonly minutesModuleIds: readonly number[];
}

export function civicplusArchiveCenterSource(args: CivicPlusArchiveCenterSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Civicplus,
    sourceType: SourceType.CivicplusArchiveStructural,
    sourceConfig: {
      baseUrl: args.siteBaseUrl,
      archiveCenterAgendaModuleIds: [...args.agendaModuleIds],
      archiveCenterMinutesModuleIds: [...args.minutesModuleIds],
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
    },
  });
}
