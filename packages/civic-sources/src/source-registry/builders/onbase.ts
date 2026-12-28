import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";

export interface OnbaseStructuralArgs extends StructuralSourceArgs {

  readonly baseUrl: string;

  readonly instanceCode: string;

  readonly obpaAgency?: string;

  readonly meetingTypeNamePrefixes: readonly string[];

  readonly searchMeetingTypeIds?: readonly number[];

  readonly agendaDocType?: "attachment";
}

export function onbaseStructuralSource(args: OnbaseStructuralArgs): RegisteredMeetingSource {
  const agency = args.obpaAgency === undefined ? {} : { obpaAgency: args.obpaAgency };
  const typeIds = args.searchMeetingTypeIds === undefined
    ? {}
    : { searchMeetingTypeIds: args.searchMeetingTypeIds };
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Onbase,
    sourceType: SourceType.OnbaseStructural,
    sourceConfig: {
      instanceCode: args.instanceCode,
      baseUrl: args.baseUrl,
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      meetingTypeNamePrefixes: args.meetingTypeNamePrefixes,
      ...agency,
      ...typeIds,
    },
    steps: ["attachments", "minutes", "agenda", "reconciliation"],
    agendaDocType: args.agendaDocType,
  });
}
