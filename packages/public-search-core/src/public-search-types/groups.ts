import { MeetingType } from "@councilalerts/public-portal";
import { resolveCategoryLabels } from "@councilalerts/shared";
import type { MeetingLink, MeetingLinkAgendaItem, MeetingSummary, PublicSearchMatch } from "../archive-types.js";

export const MEETING_TYPE_LABELS: Readonly<Record<MeetingType, string>> = {
  [MeetingType.Cancelled]: "Cancelled meeting",
  [MeetingType.Continuance]: "Continued meeting",
  [MeetingType.ClosedSession]: "Closed session",
  [MeetingType.StudySession]: "Study session",
  [MeetingType.Adjourned]: "Adjourned meeting",
  [MeetingType.Special]: "Special meeting",
  [MeetingType.Regular]: "Regular meeting",
};

export interface PublicSearchMeetingJson extends MeetingSummary {

  readonly jurisdictionLabel: string;

  readonly bodyLabel: string;

  readonly meetingTypeLabel: string;
}

export interface PublicSearchMatchPlacementJson {

  readonly items: readonly MeetingLinkAgendaItem[];

  readonly matchingPages: readonly number[];

  readonly matchingPageCount: number;
}

export function encodeHomeMeeting(match: PublicSearchMatch): PublicSearchMeetingJson | null {
  if (match.homeMeetingId === null) return null;
  const home = match.meetingLinks.find((link) => link.meetingId === match.homeMeetingId);
  if (home === undefined) {
    throw new Error(`match ${match.documentId} has home meeting ${String(match.homeMeetingId)} among none of its links`);
  }
  const labels = resolveCategoryLabels(`${home.jurisdiction}.${home.body}`);
  return {
    meetingId: home.meetingId,
    date: home.date,
    meetingType: home.meetingType,
    meetingName: home.meetingName,
    jurisdiction: home.jurisdiction,
    body: home.body,
    jurisdictionLabel: labels.jurisdictionLabel,
    bodyLabel: labels.bodyLabel,
    meetingTypeLabel: MEETING_TYPE_LABELS[home.meetingType],
    agendaUrl: home.agendaUrl,
    videoUrl: home.videoUrl,
  };
}

export function encodeMatchPlacement(match: PublicSearchMatch): PublicSearchMatchPlacementJson {
  return {
    items: match.meetingLinks
      .filter((link: MeetingLink) => link.meetingId === match.homeMeetingId)
      .flatMap((link) => (link.agendaItem === null ? [] : [link.agendaItem])),
    matchingPages: match.matchingPages,
    matchingPageCount: match.matchingPageCount,
  };
}
