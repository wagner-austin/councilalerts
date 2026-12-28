import {
  AttachmentKind,
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
  finalizeParsedMeeting,
} from "@councilalerts/civic-sources";
import { MeetingPlatform, PlatformKeyType } from "@councilalerts/shared";
import type { ParsedMeeting } from "@councilalerts/civic-sources";

export function requireDefined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`expected ${what}`);
  return value;
}

export const MEETING_WITH_EVENT_ID: ParsedMeeting = finalizeParsedMeeting({
  jurisdiction: "irvine",
  bodySlug: "council",
  platform: MeetingPlatform.Granicus,
  date: "2026-05-12",
  startTime: null,
  location: null,
  meetingType: MeetingType.Regular,
  name: "City Council Regular Meeting",
  agendaUrl: "https://irvine.granicus.com/GeneratedAgendaViewer.php?event_id=2825",

  agendaExtractUrl: "https://irvine.granicus.com/DocumentViewer.php?file=agenda-2825.pdf",
  minutesUrl: "https://irvine.granicus.com/MinutesViewer.php?event_id=2825",
  videoUrl: "https://archive-video.granicus.com/irvine/irvine_abc.mp4",
  platformKeys: Object.freeze([
    Object.freeze({ keyType: PlatformKeyType.GranicusEventId, keyValue: "2825" }),
    Object.freeze({ keyType: PlatformKeyType.GranicusClipId, keyValue: "7000" }),
  ]),
  agendaItems: Object.freeze([
    Object.freeze({
      number: "1.1",
      title: "Item One",
      section: "CONSENT",
      action: "Approve",
      description: null,
      attachments: Object.freeze([
        Object.freeze({
          url: "https://irvine.granicus.com/MetaViewer.php?event_id=2825&meta_id=1",
          title: "Staff Report",
          attachmentType: AttachmentKind.StaffReport,
          content: null,
          vaultDocId: null,
          pages: null,
          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        }),
      ]),
    }),
    Object.freeze({
      number: "2.1",
      title: "Item Two",
      section: "PUBLIC HEARING",
      action: null,
      description: null,
      attachments: Object.freeze([
        Object.freeze({
          url: "https://irvine.granicus.com/MetaViewer.php?event_id=2825&meta_id=2",
          title: "Resolution",
          attachmentType: AttachmentKind.Resolution,
          content: null,
          vaultDocId: null,
          pages: null,
          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        }),
        Object.freeze({
          url: "https://irvine.granicus.com/MetaViewer.php?event_id=2825&meta_id=3",
          title: "Correspondence",
          attachmentType: AttachmentKind.Correspondence,
          content: null,
          vaultDocId: null,
          pages: null,
          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        }),
      ]),
    }),
  ]),
  minutesText: null,
  unplacedDocuments: null,
  documentAccess: OPEN_DOWNLOAD_ACCESS,
});

export const MEETING_WITHOUT_EVENT_ID: ParsedMeeting = finalizeParsedMeeting({
  jurisdiction: "irvine",
  bodySlug: "council",
  platform: MeetingPlatform.Granicus,
  date: "2026-05-13",
  startTime: null,
  location: null,
  meetingType: MeetingType.Continuance,
  name: "NOTICE OF CONTINUANCE",
  agendaUrl: null,
  agendaExtractUrl: null,
  minutesUrl: null,
  videoUrl: null,
  platformKeys: Object.freeze([]),
  agendaItems: Object.freeze([]),
  minutesText: null,
  unplacedDocuments: null,
  documentAccess: OPEN_DOWNLOAD_ACCESS,
});
