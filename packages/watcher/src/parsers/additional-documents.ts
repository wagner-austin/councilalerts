import { ADDITIONAL_DOCUMENTS_ITEM_TITLE } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";

export function additionalDocumentsItems(attachments: readonly ParsedAttachment[]): readonly ParsedAgendaItem[] {
  if (attachments.length === 0) {
    return Object.freeze([]);
  }
  return Object.freeze([
    {
      number: "",
      title: ADDITIONAL_DOCUMENTS_ITEM_TITLE,
      section: null,
      action: null,
      description: null,
      attachments,
    },
  ]);
}
