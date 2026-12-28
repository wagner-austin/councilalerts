import { AttachmentKind } from "../../../src/parsers/meeting-types/attachment-kind.js";
import { finalizeParsedMeeting } from "../../../src/parsers/meeting-types/digest.js";
import { MeetingPlatform, PlatformKeyType } from "@councilalerts/shared";
import { MeetingType } from "../../../src/parsers/meeting/meeting-type.js";
import type { ParsedAgendaItem } from "../../../src/parsers/meeting-types/agenda-item.js";
import type { ParsedAttachment } from "../../../src/parsers/meeting-types/attachment.js";
import type { ParsedMeeting } from "../../../src/parsers/meeting-types/meeting.js";
import { OPEN_DOWNLOAD_ACCESS } from "../../../src/parsers/download-access.js";

const FIXTURE_ATTACHMENT_FULL: ParsedAttachment = {
  url: "https://irvine.granicus.com/MetaViewer.php?meta_id=12345",
  title: "Staff Report — Item 1.1",
  attachmentType: AttachmentKind.StaffReport,
  content: "Extracted PDF text body…",
  vaultDocId: "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  pages: { first: 9, last: 11 },
  downloadAccess: OPEN_DOWNLOAD_ACCESS,
};

const FIXTURE_ATTACHMENT_FRESH: ParsedAttachment = {
  url: "https://irvine.granicus.com/MetaViewer.php?meta_id=99999",
  title: "Resolution 2026-014",
  attachmentType: AttachmentKind.Resolution,
  content: null,
  vaultDocId: null,
  pages: null,
  downloadAccess: OPEN_DOWNLOAD_ACCESS,
};
const FIXTURE_AGENDA_ITEM_FULL: ParsedAgendaItem = {
  number: "3.1",
  title: "Approve the FY 2026-27 Operating Budget",
  section: "CONSENT CALENDAR",
  action: "Approve",
  description: "Resolution approving the operating budget for the next fiscal cycle.",
  attachments: [FIXTURE_ATTACHMENT_FULL, FIXTURE_ATTACHMENT_FRESH],
};
const FIXTURE_AGENDA_ITEM_MINIMAL: ParsedAgendaItem = {
  number: "1.1",
  title: "Call to order",
  section: null,
  action: null,
  description: null,
  attachments: [],
};
export const FIXTURE_MEETING_FULL: ParsedMeeting = finalizeParsedMeeting({
  jurisdiction: "irvine",
  bodySlug: "council",
  platform: MeetingPlatform.Granicus,
  date: "2026-05-12",
  startTime: "16:00",
  location: "Council Chambers",
  meetingType: MeetingType.Regular,
  name: "City Council Regular Meeting",
  agendaUrl: "https://irvine.granicus.com/GeneratedAgendaViewer.php?event_id=1234",
  agendaExtractUrl: null,
  minutesUrl: "https://irvine.granicus.com/MinutesViewer.php?clip_id=5678",
  videoUrl: "https://irvine.granicus.com/MediaPlayer.php?clip_id=5678",
  platformKeys: [
    { keyType: PlatformKeyType.GranicusEventId, keyValue: "1234" },
    { keyType: PlatformKeyType.GranicusClipId, keyValue: "5678" },
  ],
  agendaItems: [FIXTURE_AGENDA_ITEM_FULL, FIXTURE_AGENDA_ITEM_MINIMAL],
  minutesText: null,
  unplacedDocuments: ["Written Communications Received After Posting"],
  documentAccess: OPEN_DOWNLOAD_ACCESS,
});
