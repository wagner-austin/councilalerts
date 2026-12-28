import { OPEN_DOWNLOAD_ACCESS, requireTranscriptionKeyType, type TranscriptionSource } from "@councilalerts/civic-sources";
import { PlatformKeyType, findPlatformKey } from "@councilalerts/shared";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import type {
  ParsedItem,
} from "../parsers/registry.js";
import {
  _baseMeetingMetadata,
} from "./common.js";

export function projectMeetingsForTranscribeMeeting(
  meetings: readonly ParsedMeeting[],
  _actionConfig: Readonly<Record<string, unknown>>,
  source: TranscriptionSource,
): readonly ParsedItem[] {
  const keyType = requireTranscriptionKeyType(source);
  const items: ParsedItem[] = [];
  for (const meeting of meetings) {
    if (meeting.videoUrl === null) continue;
    const metadata: Record<string, string> = { ..._baseMeetingMetadata(meeting) };
    const clipId = findPlatformKey(meeting.platformKeys, PlatformKeyType.GranicusClipId);
    if (clipId !== null) {
      metadata["clipId"] = clipId;
    }

    if (meeting.videoPassword.length > 0) {
      metadata["videoPassword"] = meeting.videoPassword;
    }

    const key = findPlatformKey(meeting.platformKeys, keyType);
    if (key === null) {
      throw new Error(
        `projectMeetingsForTranscribeMeeting: meeting carries no ${keyType} ` +
          `key, the key ${source.sourceType} meetings are transcribed under — ` +
          `orchestrator for ${JSON.stringify(meeting.platform)} regressed; ` +
          `refusing to project a URL-keyed transcribe item because that ` +
          `re-creates the HID dup-row pattern. meeting=${JSON.stringify({
            jurisdiction: meeting.jurisdiction,
            bodySlug: meeting.bodySlug,
            date: meeting.date,
            videoUrl: meeting.videoUrl,
            platformKeyTypes: meeting.platformKeys.map((k) => k.keyType),
          })}`,
      );
    }
    items.push(
      Object.freeze({
        key,
        title: meeting.name,
        url: meeting.videoUrl,
        publishedAt: meeting.date,
        metadata: Object.freeze(metadata),

        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      }),
    );
  }
  return Object.freeze(items);
}
