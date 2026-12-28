import type { ParsedAgendaItem } from "./meeting-types/agenda-item.js";
import type { ParsedAttachment } from "./meeting-types/attachment.js";

export const OTHER_DOCUMENTS_ITEM = "Other Documents";

export const ADDITIONAL_DOCUMENTS_ITEM_TITLE = "Additional Documents";

export const MEETING_DOCUMENTS_ITEM_TITLE = "Meeting Documents";

export const UNSECTIONED_ITEM_TITLE = "Attachments without a section heading";

export const AGENDA_PACKET_ITEM_TITLE = "Agenda Packet";

export const DOCUMENT_HOLDER_ITEM_TITLES: readonly string[] = Object.freeze([
  OTHER_DOCUMENTS_ITEM,
  ADDITIONAL_DOCUMENTS_ITEM_TITLE,
  MEETING_DOCUMENTS_ITEM_TITLE,
  UNSECTIONED_ITEM_TITLE,
  AGENDA_PACKET_ITEM_TITLE,
]);

export function meetingDocumentsItem(attachments: readonly ParsedAttachment[]): ParsedAgendaItem {
  return Object.freeze({
    number: "1",
    title: MEETING_DOCUMENTS_ITEM_TITLE,
    section: null,
    action: null,
    description: null,
    attachments,
  });
}

export function otherDocumentsItems(attachments: readonly ParsedAttachment[]): readonly ParsedAgendaItem[] {
  if (attachments.length === 0) {
    return Object.freeze([]);
  }
  return Object.freeze([
    Object.freeze({
      number: OTHER_DOCUMENTS_ITEM,
      title: OTHER_DOCUMENTS_ITEM,
      section: null,
      action: null,
      description: null,
      attachments: Object.freeze([...attachments]),
    }),
  ]);
}
