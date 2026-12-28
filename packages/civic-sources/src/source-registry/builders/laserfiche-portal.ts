import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { openCitiesAgendaHostSourceConfig, type OpenCitiesAgendaHostArgs } from "./agenda-host.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { minutesApprovalsSourceConfig } from "./minutes-approvals.js";
import { LaserficheLayout } from "../../clients/laserfiche-portal/layout.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";
import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";
import type { PlatformKeyType } from "@councilalerts/shared";

export interface LaserfichePortalSourceBaseArgs extends StructuralSourceArgs {

  readonly baseUrl: string;

  readonly repo: string;

  readonly lastMeetingDate?: string;

  readonly itemsDeferTo?: PlatformKeyType;

  readonly minutesApprovals?: MinutesApprovalSource;
}

export interface LaserficheDatedDocumentsSourceArgs extends LaserfichePortalSourceBaseArgs {
  readonly layout: LaserficheLayout.DatedDocuments;

  readonly documentFolderIds: readonly number[];

  readonly reportFolderId: number;

  readonly agendaHost?: OpenCitiesAgendaHostArgs;
}

export interface LaserficheMeetingFoldersSourceArgs extends LaserfichePortalSourceBaseArgs {
  readonly layout: LaserficheLayout.MeetingFolders;

  readonly meetingsFolderId: number;
}

function layoutFields(args: LaserficheDatedDocumentsSourceArgs | LaserficheMeetingFoldersSourceArgs): Record<string, unknown> {
  return args.layout === LaserficheLayout.DatedDocuments
    ? {
      laserficheLayout: args.layout,
      laserficheDocumentFolderIds: [...args.documentFolderIds],
      laserficheReportFolderId: args.reportFolderId,
      ...openCitiesAgendaHostSourceConfig(args.agendaHost),
    }
    : { laserficheLayout: args.layout, laserficheMeetingsFolderId: args.meetingsFolderId };
}

export function laserfichePortalStructuralSource(
  args: LaserficheDatedDocumentsSourceArgs | LaserficheMeetingFoldersSourceArgs,
): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.LaserfichePortal,
    sourceType: SourceType.LaserfichePortalStructural,
    sourceConfig: {
      baseUrl: args.baseUrl,
      laserficheRepo: args.repo,
      ...layoutFields(args),
      ...(args.lastMeetingDate === undefined ? {} : { laserficheLastMeetingDate: args.lastMeetingDate }),
      ...(args.itemsDeferTo === undefined ? {} : { laserficheItemsDeferTo: args.itemsDeferTo }),
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      ...minutesApprovalsSourceConfig(args.minutesApprovals, "minutesApprovalLoneReport"),
    },
  });
}
