import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import type { LoneMinutesReport } from "../../parsers/meeting/minutes-by-date.js";
import { buildPrimeGovBase } from "../../clients/primegov/urls.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";

interface PrimeGovSourceBaseArgs extends StructuralSourceArgs {

  readonly primegovTenant: string;

  readonly primegovCommitteeId: number;
}

export type PrimeGovSourceArgs =
  | (PrimeGovSourceBaseArgs & {

    readonly ingestionTier?: "full";

    readonly minutesOtherBodyNames: readonly string[];

    readonly loneMinutesReport: LoneMinutesReport;
  })
  | (PrimeGovSourceBaseArgs & {

    readonly ingestionTier: "schedule";
    readonly minutesOtherBodyNames?: never;
    readonly loneMinutesReport?: never;
  });

export function primegovStructuralSource(args: PrimeGovSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.PrimeGov,
    sourceType: SourceType.PrimeGovStructural,
    sourceConfig: {
      baseUrl: buildPrimeGovBase(args.primegovTenant),
      primegovCommitteeId: args.primegovCommitteeId,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...(args.ingestionTier === "schedule"
        ? {}
        : {

          ...(args.minutesOtherBodyNames.length === 0 ? {} : { minutesOtherBodyNames: args.minutesOtherBodyNames }),
          primegovLoneMinutesReport: args.loneMinutesReport,

          minutesApprovalLoneReport: args.loneMinutesReport,
        }),
    },
  });
}
