import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";
import type { FileRootMove } from "../types/file-root-move.js";

export interface WordpressYearPagesSourceArgs extends StructuralSourceArgs {

  readonly baseUrl: string;

  readonly titlePattern: string;

  readonly fileRootMoves: readonly FileRootMove[];

  readonly minutesApprovals?: MinutesApprovalSource;
}

export function wordpressYearPagesStructuralSource(args: WordpressYearPagesSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.WordpressYearPages,
    sourceType: SourceType.WordpressYearPagesStructural,
    sourceConfig: {
      baseUrl: args.baseUrl,
      titlePattern: args.titlePattern,

      ...(args.fileRootMoves.length === 0
        ? {}
        : {
          wordpressRetiredFileRoots: args.fileRootMoves.map((m) => m.retired),
          wordpressCurrentFileRoots: args.fileRootMoves.map((m) => m.current),
        }),
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
    },
  });
}
