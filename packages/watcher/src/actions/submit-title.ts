import { normalizeDocumentTitle } from "@councilalerts/shared";

import type { ParsedItem } from "../parsers/registry.js";

export function composeSubmitTitle(item: ParsedItem, category: string): string {
  return normalizeDocumentTitle({
    category,
    rawTitle: item.title,

    meetingDate: item.metadata["meetingDate"] ?? item.publishedAt,
    agendaItemNumber: item.metadata["agendaItemNumber"] ?? "",
    meetingName: item.metadata["meetingName"] ?? "",
  });
}
