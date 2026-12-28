import type { RawMtgAgendaItemRow } from "../types/mtg-agenda-item.js";
import type { RawMtgAttachmentRow } from "../types/mtg-attachment.js";
import type { RawMtgMeetingRow } from "../types/mtg-meeting.js";
import type { RawMtgTranscriptSegmentRow } from "../types/mtg-transcript-segment.js";

export function toMtgMeetingRow(
  row: Readonly<Record<string, unknown>>,
): RawMtgMeetingRow {
  return {
    id: row["id"],
    body_id: row["body_id"],
    date: row["date"],
    start_time: row["start_time"],
    location: row["location"],
    meeting_type: row["meeting_type"],
    name: row["name"],
    agenda_url: row["agenda_url"],
    agenda_extract_url: row["agenda_extract_url"],
    minutes_url: row["minutes_url"],
    video_url: row["video_url"],
    agenda_status: row["agenda_status"],
    minutes_content: row["minutes_content"],
    scraped_at: row["scraped_at"],
    transcript_vault_id: row["transcript_vault_id"],
    minutes_vault_id: row["minutes_vault_id"],
    agenda_doc_id: row["agenda_doc_id"],
    is_primary: row["is_primary"],
  };
}

export function toMtgAgendaItemRow(
  row: Readonly<Record<string, unknown>>,
): RawMtgAgendaItemRow {
  return {
    id: row["id"],
    meeting_id: row["meeting_id"],
    number: row["number"],
    title: row["title"],
    section: row["section"],
    action: row["action"],
    description: row["description"],
    position: row["position"],
  };
}

export function toMtgAttachmentRow(
  row: Readonly<Record<string, unknown>>,
): RawMtgAttachmentRow {
  return {
    id: row["id"],
    agenda_item_id: row["agenda_item_id"],
    url: row["url"],
    title: row["title"],
    attachment_type: row["attachment_type"],
    content: row["content"],
    vault_doc_id: row["vault_doc_id"],
    recovery_url: row["recovery_url"],
    page_first: row["page_first"],
    page_last: row["page_last"],
    written_by: row["written_by"],
  };
}

export function toMtgTranscriptSegmentRow(
  row: Readonly<Record<string, unknown>>,
): RawMtgTranscriptSegmentRow {
  return {
    id: row["id"],
    meeting_id: row["meeting_id"],
    start_time: row["start_time"],
    end_time: row["end_time"],
    text: row["text"],
    source: row["source"],
  };
}

export function _requireFirstRow(
  row: Readonly<Record<string, unknown>> | undefined,
  op: string,
): Readonly<Record<string, unknown>> {
  if (row === undefined) {
    throw new Error(`${op}: query returned no row`);
  }
  return row;
}
