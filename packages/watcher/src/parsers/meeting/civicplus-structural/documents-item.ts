import {
  MEETING_DOCUMENTS_ITEM_TITLE,
  OPEN_DOWNLOAD_ACCESS,
} from "@councilalerts/civic-sources";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import type { PlatformPolicy } from "../platform-adapter.js";

export function meetingDocumentsItem(
  agendaUrl: string,
  title: string,
  policy: PlatformPolicy,
): ParsedAgendaItem {
  return {
    number: "",
    title: MEETING_DOCUMENTS_ITEM_TITLE,
    section: null,
    action: null,
    description: null,
    attachments: [
      policy.attachment({
        url: agendaUrl,
        classificationUrl: agendaUrl,
        title,
        pages: null,
        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      }),
    ],
  };
}
