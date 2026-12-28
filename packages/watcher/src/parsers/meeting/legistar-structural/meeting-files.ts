import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import type {
  LegistarEventItem,
  LegistarInSitePage,
  LegistarMeetingFile,
} from "../../../clients/legistar/types.js";
import { PLATFORM_POLICY } from "../meeting-draft.js";
import type { PlatformPolicy } from "../platform-adapter.js";

export function projectMeetingFileItems(
  page: LegistarInSitePage | null,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): readonly ParsedAgendaItem[] {
  const byLabel = new Map<string, LegistarMeetingFile[]>();
  for (const file of page?.meetingFiles ?? []) {
    byLabel.set(file.label, [...(byLabel.get(file.label) ?? []), file]);
  }
  return Object.freeze(
    [...byLabel].map(([label, files]) =>
      Object.freeze({
        number: label,
        title: label,
        section: null,
        action: null,
        description: null,
        attachments: Object.freeze(
          files.map((file) =>
            classifyFile({
              url: file.url,
              classificationUrl: file.url,
              title: label,
              pages: null,
              downloadAccess: OPEN_DOWNLOAD_ACCESS,
            }),
          ),
        ),
      }),
    ),
  );
}

export function unplacedItemFiles(
  page: LegistarInSitePage | null,
  items: readonly LegistarEventItem[],
): readonly string[] | null {
  if (page === null) return null;
  const held = new Set(items.map((item) => item.matterFile));
  return Object.freeze(page.itemFileNumbers.filter((file) => !held.has(file)).map((file) => `File ${file}`));
}
