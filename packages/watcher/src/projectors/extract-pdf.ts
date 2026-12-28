import { pageSpanSuffix } from "@councilalerts/civic-sources";
import { requireMember } from "@councilalerts/shared";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import type {
  ParsedItem,
} from "../parsers/registry.js";
import {
  ExtractPdfMeetingSource,
  _baseMeetingMetadata,
} from "./common.js";

export function projectAttachmentItems(
  meetings: readonly ParsedMeeting[],
): readonly ParsedItem[] {
  const items: ParsedItem[] = [];
  for (const meeting of meetings) {
    const base = _baseMeetingMetadata(meeting);
    for (const item of meeting.agendaItems) {
      for (const attachment of item.attachments) {
        const metadata: Record<string, string> = { ...base };
        metadata["agendaItemNumber"] = item.number;
        metadata["attachmentType"] = attachment.attachmentType;
        items.push(
          Object.freeze({
            key: `${attachment.url}${pageSpanSuffix(attachment.pages)}`,
            title: attachment.title,
            url: attachment.url,
            publishedAt: meeting.date,
            metadata: Object.freeze(metadata),

            downloadAccess: attachment.downloadAccess,
            ...(attachment.pages !== null
              ? { pages: attachment.pages }
              : {}),
          }),
        );
      }
    }
  }
  return Object.freeze(items);
}

function _meetingLevelExtractItem(
  meeting: ParsedMeeting,
  url: string,
): ParsedItem {
  if (meeting.contentDigest.length === 0) {
    throw new Error(
      `_meetingLevelExtractItem(${meeting.jurisdiction}.${meeting.bodySlug} ${meeting.date}): ` +
        "contentDigest is empty — the meeting-level document identity would " +
        "collapse to the URL alone and freeze at first extraction (PM-109). " +
        "Emit ParsedMeeting via finalizeParsedMeeting.",
    );
  }
  const versionedKey = `${url}|${meeting.contentDigest}`;
  return Object.freeze({

    title: meeting.name,
    key: versionedKey,
    url,
    publishedAt: meeting.date,
    metadata: _baseMeetingMetadata(meeting),

    downloadAccess: meeting.documentAccess,

    dedupKey: versionedKey,
  });
}

export function projectMinutesItems(
  meetings: readonly ParsedMeeting[],
): readonly ParsedItem[] {
  const items: ParsedItem[] = [];
  for (const meeting of meetings) {
    if (meeting.minutesUrl === null) continue;
    items.push(_meetingLevelExtractItem(meeting, meeting.minutesUrl));
  }
  return Object.freeze(items);
}

export function projectAgendaItems(
  meetings: readonly ParsedMeeting[],
): readonly ParsedItem[] {
  const items: ParsedItem[] = [];
  for (const meeting of meetings) {
    if (meeting.agendaExtractUrl === null) continue;
    items.push(_meetingLevelExtractItem(meeting, meeting.agendaExtractUrl));
  }
  return Object.freeze(items);
}

export function projectMeetingsForExtractPdf(
  meetings: readonly ParsedMeeting[],
  actionConfig: Readonly<Record<string, unknown>>,
): readonly ParsedItem[] {
  const source = requireMember(
    actionConfig["source"],
    "actionConfig.source",
    ExtractPdfMeetingSource,
  );
  if (source === ExtractPdfMeetingSource.Attachments) return projectAttachmentItems(meetings);
  if (source === ExtractPdfMeetingSource.Minutes) return projectMinutesItems(meetings);
  return projectAgendaItems(meetings);
}
