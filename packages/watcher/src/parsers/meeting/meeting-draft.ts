import { finalizeParsedMeeting, freshAttachment, normalizeMeetingType } from "@councilalerts/civic-sources";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import { completeListedFiles } from "./listed-files.js";
import { classifyAttachment } from "./attachment-kind.js";
import type { MeetingDraft, PlatformPolicy, RawPlatformFile } from "./platform-adapter.js";

export const PLATFORM_POLICY: PlatformPolicy = Object.freeze({
  meetingType: normalizeMeetingType,
  attachment: (file: RawPlatformFile) => freshAttachment({
    url: file.url,
    title: file.title,
    attachmentType: classifyAttachment(file.title, file.classificationUrl),
    downloadAccess: file.downloadAccess,
  }, file.pages),
});

export async function finalizeMeetingDraft(draft: MeetingDraft): Promise<ParsedMeeting> {
  const meeting = finalizeParsedMeeting({
    ...draft.meeting,
    meetingType: PLATFORM_POLICY.meetingType(draft.typeEvidence),
  });
  const complete = completeListedFiles(meeting, draft.listedFiles, PLATFORM_POLICY);
  return draft.afterFinalize === null ? complete : draft.afterFinalize(complete);
}
