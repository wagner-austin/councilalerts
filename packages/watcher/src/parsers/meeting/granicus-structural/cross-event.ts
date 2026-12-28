import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import type { ListedPlatformFiles, OmittedPlatformFile } from "../platform-adapter.js";

export function _extractGranicusIdFromUrl(
  url: string,
  paramName: string,
): string | null {

  const escaped = paramName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`[?&]${escaped}=([^&]*)`);
  const m = re.exec(url);
  if (m === null) {
    return null;
  }
  const captured = m[1];
  if (captured === undefined || captured.length === 0) {
    return null;
  }
  return captured;
}

export function _attachmentBelongsToMeeting(
  url: string,
  meetingEventId: string | null,
  meetingClipId: string | null,
): boolean {
  const urlEventId = _extractGranicusIdFromUrl(url, "event_id");
  const urlClipId = _extractGranicusIdFromUrl(url, "clip_id");
  if (urlEventId === null && urlClipId === null) {
    return true;
  }
  if (
    urlEventId !== null &&
    meetingEventId !== null &&
    urlEventId === meetingEventId
  ) {
    return true;
  }
  if (
    urlClipId !== null &&
    meetingClipId !== null &&
    urlClipId === meetingClipId
  ) {
    return true;
  }
  return false;
}

export function filterCrossEventAttachments(
  items: readonly ParsedAgendaItem[],
  eventId: string | null,
  clipId: string | null,
): readonly ParsedAgendaItem[] {
  return Object.freeze(
    items.map((item) =>
      Object.freeze({
        ...item,
        attachments: Object.freeze(
          item.attachments.filter((att) =>
            _attachmentBelongsToMeeting(att.url, eventId, clipId),
          ),
        ),
      }),
    ),
  );
}

export function granicusListedFiles(
  documents: readonly ParsedAttachment[] | null,
  items: readonly ParsedAgendaItem[],
  eventId: string | null,
  clipId: string | null,
  sourceUrl: string | null,
): ListedPlatformFiles {
  if (documents === null) {
    return { kind: "failed", sourceUrl, reason: "source_document_list_unread" };
  }
  const omissions = new Map<string, OmittedPlatformFile>();
  for (const file of [...documents, ...items.flatMap((item) => item.attachments)]) {
    if (!_attachmentBelongsToMeeting(file.url, eventId, clipId)) {
      omissions.set(file.url, { title: file.title, url: file.url, reason: "different_meeting" });
    }
  }
  return {
    kind: "read",
    files: documents.filter((file) => _attachmentBelongsToMeeting(file.url, eventId, clipId))
      .map((file) => ({ kind: "parsed", file })),
    omissions: [...omissions.values()],
  };
}
