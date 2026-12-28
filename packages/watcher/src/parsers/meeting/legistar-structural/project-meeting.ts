import {
  finalizeParsedMeeting,
  MeetingType,
  minutesUrlForSession,
  normalizeMeetingLocation,
  OPEN_DOWNLOAD_ACCESS,
  parseWallClockTime,
} from "@councilalerts/civic-sources";
import type {
  MinutesApprovalFile,
  ParsedAgendaItem,
  ParsedAttachment,
  ParsedMeeting,
  ScheduledMeetingLinks,
} from "@councilalerts/civic-sources";
import { MeetingPlatform, PlatformKeyType } from "@councilalerts/shared";
import type { AgendaCenterOutlineItem } from "../../../clients/civicplus-agendacenter/outline.js";
import {
  buildEventRecordingUrl as buildLegistarEventRecordingUrl,
} from "../../../clients/legistar/recording-url.js";
import type {
  LegistarEvent,
  LegistarEventItem,
  LegistarInSitePage,
  LegistarMatterAttachment,
} from "../../../clients/legistar/types.js";
import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import type { PrintedAgenda } from "../../agenda-pdf/printed-notice.js";
import type { ScheduledHorizon } from "../../registry.js";
import { projectHostedAgendaItems } from "../hosted-agenda.js";
import { PLATFORM_POLICY } from "../meeting-draft.js";
import type { ListedPlatformFile, MeetingDraft, MeetingTypeEvidence, PlatformPolicy } from "../platform-adapter.js";
import { readLegistarAgenda, type LegistarAgendaEntry } from "./agenda-outline.js";
import {
  detectCancelled,
  postsOnlyCancellation,
  sittingRows,
} from "./event-kinds.js";
import {
  projectAttachmentToParsedAttachment,
  projectPrintedItems,
} from "./matter-documents.js";
import { projectMeetingFileItems, unplacedItemFiles } from "./meeting-files.js";

export function eventDateToIso(eventDateRaw: string): string {
  return eventDateRaw.slice(0, 10);
}

export interface LegistarEnrichedEvent extends LegistarEvent {
  readonly inSiteMinutesFile: string | null;
  readonly inSitePage: LegistarInSitePage | null;
  readonly hostedItems: readonly AgendaCenterOutlineItem[];
}

export function projectEventItemToAgendaItem(
  entry: LegistarAgendaEntry,
  attachmentsByMatterId: ReadonlyMap<number, readonly LegistarMatterAttachment[]>,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): ParsedAgendaItem {
  const item = entry.row;
  const attachments: readonly ParsedAttachment[] =
    item.matterId !== null
      ? (attachmentsByMatterId.get(item.matterId) ?? []).map((att) =>
        projectAttachmentToParsedAttachment(att, classifyFile),
      )
      : [];
  return Object.freeze({
    number: item.agendaNumber ?? `i.${String(item.eventItemId)}`,
    title: entry.title,
    section: entry.section,
    action: item.actionName,
    description: entry.description,
    attachments: Object.freeze(attachments),
  });
}

function unplacedDocuments(
  gridFiles: readonly string[] | null,
  printed: PrintedAgenda,
): readonly string[] | null {
  return gridFiles === null ? printed.unplaced : [...gridFiles, ...(printed.unplaced ?? [])];
}

export function listingTypeEvidence(event: LegistarEvent): MeetingTypeEvidence {
  return {
    name: event.bodyName,
    declared: null,
    cancelled: false,
    printedNotice: null,
    comment: event.comment,
    fileSuffix: null,
    bodyLabel: event.bodyName,
    bodyName: null,
  };
}

export function eventMinutesUrl(
  event: LegistarEnrichedEvent,
  minutesByDate: ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]>,
  meetingType: MeetingType,
): string | null {
  return (
    event.minutesFile ??
    minutesUrlForSession(minutesByDate, eventDateToIso(event.eventDate), meetingType) ??
    event.inSiteMinutesFile
  );
}

export function buildLegistarMeetingDraft(
  event: LegistarEnrichedEvent,
  items: readonly LegistarEventItem[],
  attachmentsByMatterId: ReadonlyMap<number, readonly LegistarMatterAttachment[]>,
  minutesByDate: ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]>,
  jurisdiction: string,
  bodySlug: string,
  printed: PrintedAgenda,
  policy: PlatformPolicy = PLATFORM_POLICY,
  afterFinalize: MeetingDraft["afterFinalize"] = null,
): MeetingDraft {
  const date = eventDateToIso(event.eventDate);
  const { notice, rows } = sittingRows(items);
  const cancelled =
    detectCancelled(event) ||
    notice === MeetingType.Cancelled ||
    (rows.length === 0 && printed.items.length === 0 && postsOnlyCancellation(event.inSitePage));
  const printedEvidence = printedMeetingEvidence(printed);
  const typeEvidence: MeetingTypeEvidence = {
    name: event.bodyName,
    declared: null,
    cancelled,
    printedNotice: {
      notice: notice ?? printedEvidence.notice,
      sitting: printedEvidence.sitting,
    },
    comment: event.comment,
    fileSuffix: null,
    bodyLabel: event.bodyName,
    bodyName: null,
  };
  const meetingType = policy.meetingType(typeEvidence);
  const minutesUrl = eventMinutesUrl(event, minutesByDate, meetingType);
  const agendaItems: readonly ParsedAgendaItem[] = [
    ...readLegistarAgenda(rows).map((entry) =>
      projectEventItemToAgendaItem(entry, attachmentsByMatterId, policy.attachment),
    ),
    ...projectPrintedItems(printed, attachmentsByMatterId, policy.attachment),
    ...projectMeetingFileItems(event.inSitePage, policy.attachment),
    ...projectHostedAgendaItems(event.hostedItems),
  ];
  const listedFiles: readonly ListedPlatformFile[] = (event.inSitePage?.meetingFiles ?? []).map(
    (file): ListedPlatformFile => ({
      kind: "raw",
      file: {
        url: file.url,
        classificationUrl: file.url,
        title: file.label,
        pages: null,
        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      },
    }),
  );
  return {
    meeting: {
      jurisdiction,
      bodySlug,
      platform: MeetingPlatform.Legistar,
      date,
      startTime: parseWallClockTime(event.eventTime, `Event(${String(event.eventId)}).EventTime`),
      location: normalizeMeetingLocation(event.eventLocation),
      name: event.bodyName,
      agendaUrl: event.agendaFile ?? event.inSiteUrl,
      agendaExtractUrl: cancelled ? null : event.agendaFile,
      minutesUrl,
      videoUrl: buildLegistarEventRecordingUrl(event.inSiteUrl, event.media),
      platformKeys: [
        { keyType: PlatformKeyType.LegistarEventId, keyValue: String(event.eventId) },
      ],
      agendaItems,
      minutesText: null,
      unplacedDocuments: unplacedDocuments(unplacedItemFiles(event.inSitePage, rows), printed),
      unservedDocuments: [],
      itemsDeferTo: null,
      distinctFrom: [],
      documentAccess: OPEN_DOWNLOAD_ACCESS,
      videoPassword: "",
      scheduled: false,
      scheduledLinks: null,
    },
    typeEvidence,
    listedFiles: { kind: "read", files: listedFiles, omissions: [] },
    afterFinalize,
  };
}

export function projectScheduledEventToMeeting(
  event: LegistarEvent,
  jurisdiction: string,
  bodySlug: string,
  scheduledLinks: ScheduledMeetingLinks | null = null,
  resolveType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): ParsedMeeting {
  return finalizeParsedMeeting({
    jurisdiction,
    bodySlug,
    platform: MeetingPlatform.Legistar,
    date: eventDateToIso(event.eventDate),
    startTime: parseWallClockTime(
      event.eventTime,
      `Event(${String(event.eventId)}).EventTime`,
    ),
    location: normalizeMeetingLocation(event.eventLocation),
    meetingType: resolveType(listingTypeEvidence(event)),
    name: event.bodyName,
    agendaUrl: null,
    agendaExtractUrl: null,
    minutesUrl: null,
    videoUrl: null,
    platformKeys: [
      { keyType: PlatformKeyType.LegistarEventId, keyValue: String(event.eventId) },
    ],
    agendaItems: [],
    minutesText: null,
    unplacedDocuments: null,
    documentAccess: OPEN_DOWNLOAD_ACCESS,
    scheduled: true,
    scheduledLinks,
  });
}

export function selectScheduleTierLegistarEvents(
  allEvents: readonly LegistarEvent[],
  horizon: ScheduledHorizon | null,
): readonly LegistarEvent[] {
  if (horizon === null) {
    return Object.freeze([]);
  }
  return Object.freeze(
    allEvents.filter((e) => {
      if (detectCancelled(e)) return false;
      if ((e.agendaStatusName ?? "").trim().toLowerCase() === "hidden") {
        return false;
      }
      const isoDate = eventDateToIso(e.eventDate);
      return isoDate >= horizon.today && isoDate <= horizon.through;
    }),
  );
}

export function projectScheduleTierEventToMeeting(
  event: LegistarEvent,
  jurisdiction: string,
  bodySlug: string,
  resolveType: PlatformPolicy["meetingType"] = PLATFORM_POLICY.meetingType,
): ParsedMeeting {
  const agendaUrl =
    event.agendaFile ??
    (event.agendaLastPublishedUtc !== null ? event.inSiteUrl : null);
  const videoUrl = buildLegistarEventRecordingUrl(event.inSiteUrl, event.media);
  const scheduledLinks: ScheduledMeetingLinks | null =
    agendaUrl === null && videoUrl === null
      ? null
      : Object.freeze({ agendaUrl, videoUrl });
  return projectScheduledEventToMeeting(
    event,
    jurisdiction,
    bodySlug,
    scheduledLinks,
    resolveType,
  );
}

export function selectScheduledLegistarEvents(
  allEvents: readonly LegistarEvent[],
  publishedEvents: readonly LegistarEvent[],
  horizon: ScheduledHorizon | null,
): readonly LegistarEvent[] {
  if (horizon === null) return [];
  const publishedIds = new Set(publishedEvents.map((e) => e.eventId));
  const publishedSlots = new Set(
    publishedEvents.map(
      (e) => `${eventDateToIso(e.eventDate)}\u0000${e.eventTime ?? ""}`,
    ),
  );
  return allEvents.filter((e) => {
    if (publishedIds.has(e.eventId)) return false;
    if (e.media !== null || e.minutesFile !== null) return false;
    if (detectCancelled(e)) return false;
    if ((e.agendaStatusName ?? "").trim().toLowerCase() === "hidden") {
      return false;
    }
    const isoDate = eventDateToIso(e.eventDate);
    if (isoDate < horizon.today || isoDate > horizon.through) return false;
    return !publishedSlots.has(`${isoDate}\u0000${e.eventTime ?? ""}`);
  });
}
