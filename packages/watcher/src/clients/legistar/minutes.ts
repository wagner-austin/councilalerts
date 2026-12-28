import { OPEN_DOWNLOAD_ACCESS, plainMinutesFiles } from "@councilalerts/civic-sources";
import type { MinutesApproval } from "@councilalerts/civic-sources";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { LegistarMatterAttachment } from "./types.js";

export interface LegistarMinutesMatter {
  readonly title: string;
  readonly attachments: readonly LegistarMatterAttachment[];
}

export function legistarMinutesApproval(matter: LegistarMinutesMatter): MinutesApproval {
  return {
    title: matter.title,
    files: plainMinutesFiles(
      matter.attachments.map((a) => ({
        name: a.name,
        url: a.hyperlink,
        kind: PLATFORM_POLICY.attachment({
          url: a.hyperlink,
          classificationUrl: a.hyperlink,
          title: a.name,
          pages: null,
          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        }).attachmentType,
      })),
    ),
  };
}
