import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { agendaCenterAgendaHostSourceConfig, type AgendaCenterAgendaHostArgs } from "./agenda-host.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";

interface LegistarSourceBaseArgs extends StructuralSourceArgs {

  readonly legistarClient: string;

  readonly legistarBodyIds: readonly number[];

  readonly bootstrapMaxAgeDays?: number | null;

  readonly agendaDocType?: "attachment";

  readonly agendaHost?: AgendaCenterAgendaHostArgs;
}

export type LegistarSourceArgs =
  | (LegistarSourceBaseArgs & {

    readonly ingestionTier?: "full";

    readonly minutesMatterTitlePattern: string;

    readonly minutesApprovals?: MinutesApprovalSource;
  })
  | (LegistarSourceBaseArgs & {

    readonly ingestionTier: "schedule";
    readonly minutesMatterTitlePattern?: never;
    readonly minutesApprovals?: never;
  });

export function legistarStructuralSource(args: LegistarSourceArgs): RegisteredMeetingSource {
  const source = structuralMeetingSource(args, {
    platform: MeetingPlatform.Legistar,
    sourceType: SourceType.LegistarStructural,
    sourceConfig: {
      legistarClient: args.legistarClient,
      legistarBodyIds: args.legistarBodyIds,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...(args.ingestionTier === "schedule"
        ? {}
        : { minutesMatterTitlePattern: args.minutesMatterTitlePattern }),
      ...agendaCenterAgendaHostSourceConfig(args.agendaHost),
      ...(args.ingestionTier === "schedule"
        ? {}
        : minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport")),
    },
    agendaDocType: args.agendaDocType,
  });
  return args.bootstrapMaxAgeDays === undefined
    ? source
    : { ...source, bootstrapMaxAgeDays: args.bootstrapMaxAgeDays };
}
