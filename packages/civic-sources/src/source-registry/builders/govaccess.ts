import type { RegisteredMeetingSource } from "../types/flood-control.js";
import { structuralMeetingSource, type StructuralSourceArgs } from "./structural-source.js";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";

export interface GovAccessArchiveSourceArgs extends StructuralSourceArgs {

  readonly siteBaseUrl: string;

  readonly yearPagePaths: readonly string[];

  readonly granicusSubdomain: string;

  readonly viewId: number;

  readonly titlePattern?: string;
}

export function govAccessArchiveSource(args: GovAccessArchiveSourceArgs): RegisteredMeetingSource {
  return structuralMeetingSource(args, {
    platform: MeetingPlatform.Granicus,
    sourceType: SourceType.GovaccessArchiveStructural,
    sourceConfig: {
      baseUrl: args.siteBaseUrl,
      govAccessYearPagePaths: [...args.yearPagePaths],
      jurisdiction: args.jurisdiction,
      bodySlug: args.body,
      granicusSubdomain: args.granicusSubdomain,
      viewId: args.viewId,
      ...(args.titlePattern === undefined ? {} : { titlePattern: args.titlePattern }),
    },
  });
}
