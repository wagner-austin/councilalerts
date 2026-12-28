import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { PlatformKeyType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import type { GranicusAgendaHost } from "../types/granicus-agenda-host.js";
import type { GranicusLegistarRecordings } from "../types/granicus-legistar-recordings.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";
import { minutesHostSourceConfig, type LaserficheMinutesHostArgs } from "./minutes-host.js";

export interface GranicusStructuralArgs extends StructuralSourceArgs {

  readonly granicusSubdomain: string;

  readonly viewId: number;

  readonly titlePattern?: string;

  readonly agendaHost?: GranicusAgendaHost;

  readonly minutesHost?: LaserficheMinutesHostArgs;

  readonly minutesApprovals?: MinutesApprovalSource;

  readonly parserMinutesJoin?: true;

  readonly lastMeetingDate?: string;

  readonly itemsDeferTo?: PlatformKeyType;

  readonly agendaDocType?: "attachment";

  readonly legistarRecordings?: GranicusLegistarRecordings;
}

export function granicusStructuralSource(args: GranicusStructuralArgs): RegisteredMeetingSource {
  const title = args.titlePattern === undefined ? {} : { titlePattern: args.titlePattern };
  const host = args.agendaHost === undefined ? {} : { agendaHost: args.agendaHost };
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Granicus,
    sourceType: SourceType.GranicusStructural,
    sourceConfig: {

      viewId: args.viewId,
      bodySlug: args.body,
      jurisdiction: args.jurisdiction,
      granicusSubdomain: args.granicusSubdomain,
      ...title,
      ...host,
      ...minutesHostSourceConfig(args.minutesHost),
      ...(args.parserMinutesJoin === true ? minutesApprovalsSourceConfig(args.minutesApprovals, "granicusLoneMinutesReport") : {}),
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
      ...(args.lastMeetingDate === undefined ? {} : { granicusLastMeetingDate: args.lastMeetingDate }),
      ...(args.itemsDeferTo === undefined ? {} : { granicusItemsDeferTo: args.itemsDeferTo }),
      ...(args.legistarRecordings === undefined
        ? {}
        : {
          legistarClient: args.legistarRecordings.legistarClient,
          legistarBodyIds: args.legistarRecordings.legistarBodyIds,
        }),
    },
    steps: ["attachments", "minutes", "reconciliation", "agenda"],
    agendaDocType: args.agendaDocType,
    viewId: args.viewId,
  });
}
