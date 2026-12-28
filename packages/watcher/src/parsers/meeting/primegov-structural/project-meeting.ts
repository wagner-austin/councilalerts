import {
  finalizeParsedMeeting,
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
} from "@councilalerts/civic-sources";
import type { ParsedAttachment, ParsedMeeting, PrimeGovSourceConfig, ScheduledMeetingLinks } from "@councilalerts/civic-sources";
import { MeetingPlatform, PlatformKeyType } from "@councilalerts/shared";
import type { PrimeGovClient } from "../../../clients/primegov/client.js";
import { PRIMEGOV_OUTPUT_HTML, PRIMEGOV_OUTPUT_PDF } from "../../../clients/primegov/decode.js";
import type { PrimeGovDocument, PrimeGovMeeting } from "../../../clients/primegov/decode.js";
import type { ScheduledHorizon } from "../../registry.js";
import type { ListedPlatformFile, MeetingDraft, MeetingTypeEvidence, PlatformPolicy } from "../platform-adapter.js";

export const PACKET_TEMPLATE_NAME = /\bpacket\b/i;

const AGENDA_PDF_PREFERENCE: readonly ((name: string) => boolean)[] = [
  (name: string): boolean =>
    /\bagenda\b/i.test(name) && !PACKET_TEMPLATE_NAME.test(name),
  (name: string): boolean => /\bnotice\b/i.test(name),
];

const MINUTES_TEMPLATE_NAME = /^\s*minutes\s*$/i;

const CANCELLATION_TEMPLATE_NAME = /\bcancell?ation\b/i;

export const DUPLICATE_TITLE = /\(duplicate\)/i;

export interface WalkedMeeting {
  readonly meeting: PrimeGovMeeting;
  readonly first: PrimeGovDocument;
  readonly html: PrimeGovDocument | null;
  readonly items: ParsedMeeting["agendaItems"];
  readonly unplaced: readonly string[] | null;
  readonly documents: readonly ParsedAttachment[];
}

export function meetingDate(meeting: PrimeGovMeeting): string {
  return meeting.dateTime.slice(0, 10);
}

export function pdfsOf(meeting: PrimeGovMeeting): readonly PrimeGovDocument[] {
  return meeting.documents.filter((d) => d.compileOutputType === PRIMEGOV_OUTPUT_PDF);
}

export function agendaPdf(meeting: PrimeGovMeeting): PrimeGovDocument | null {
  const pdfs = pdfsOf(meeting);
  for (const matches of AGENDA_PDF_PREFERENCE) {
    const found = pdfs.find((d) => matches(d.templateName));
    if (found !== undefined) {
      return found;
    }
  }
  return null;
}

export function meetingTypeEvidence(meeting: PrimeGovMeeting): MeetingTypeEvidence {
  return {
    name: meeting.title,
    declared: null,
    cancelled: pdfsOf(meeting).some((d) => CANCELLATION_TEMPLATE_NAME.test(d.templateName)),
    printedNotice: null,
    comment: null,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: null,
  };
}

function meetingPdfListedFiles(meeting: PrimeGovMeeting, client: PrimeGovClient): readonly ListedPlatformFile[] {
  return pdfsOf(meeting)
    .filter((d) => !PACKET_TEMPLATE_NAME.test(d.templateName))
    .map((d): ListedPlatformFile => {
      const url = client.documentUrl(d.templateId);
      return {
        kind: "raw",
        file: {
          url,
          classificationUrl: url,
          title: d.templateName.trim(),
          pages: null,
          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        },
      };
    });
}

export function buildPrimeGovMeetingDraft(
  walked: WalkedMeeting,
  config: PrimeGovSourceConfig,
  client: PrimeGovClient,
): MeetingDraft {
  const { meeting, first, html, items } = walked;
  const agenda = agendaPdf(meeting);
  const minutes = pdfsOf(meeting).find((d) => MINUTES_TEMPLATE_NAME.test(d.templateName));
  const reference =
    html !== null
      ? client.meetingPageUrl(html.templateId)
      : client.documentUrl((agenda ?? first).templateId);
  return {
    meeting: {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      platform: MeetingPlatform.PrimeGov,
      date: meetingDate(meeting),
      startTime: meeting.dateTime.slice(11, 16),
      location: meeting.location,
      name: meeting.title.trim(),
      agendaUrl: reference,
      agendaExtractUrl: agenda === null ? null : client.documentUrl(agenda.templateId),
      minutesUrl: minutes === undefined ? null : client.documentUrl(minutes.templateId),
      videoUrl: meeting.videoUrl,
      platformKeys: [
        { keyType: PlatformKeyType.PrimeGovMeetingId, keyValue: String(meeting.id) },
      ],
      agendaItems: items,
      minutesText: null,
      unplacedDocuments: walked.unplaced,
      unservedDocuments: [],
      itemsDeferTo: null,
      distinctFrom: [],
      documentAccess: OPEN_DOWNLOAD_ACCESS,
      videoPassword: "",
      scheduled: false,
      scheduledLinks: null,
    },
    typeEvidence: meetingTypeEvidence(meeting),
    listedFiles: {
      kind: "read",
      files: [
        ...meetingPdfListedFiles(meeting, client),
        ...walked.documents.map((file): ListedPlatformFile => ({ kind: "parsed", file })),
      ],
      omissions: [],
    },
    afterFinalize: null,
  };
}

export function selectScheduleTierPrimeGovMeetings(
  meetings: readonly PrimeGovMeeting[],
  horizon: ScheduledHorizon | null,
  resolveType: PlatformPolicy["meetingType"],
): readonly PrimeGovMeeting[] {
  if (horizon === null) {
    return Object.freeze([]);
  }
  return Object.freeze(
    meetings.filter((meeting) => {
      if (resolveType(meetingTypeEvidence(meeting)) === MeetingType.Cancelled) {
        return false;
      }
      const date = meetingDate(meeting);
      return date >= horizon.today && date <= horizon.through;
    }),
  );
}

function scheduledAgendaUrl(
  meeting: PrimeGovMeeting,
  client: PrimeGovClient,
): string | null {
  const html = meeting.documents.find((d) => d.compileOutputType === PRIMEGOV_OUTPUT_HTML);
  if (html !== undefined) {
    return client.meetingPageUrl(html.templateId);
  }
  const agenda = agendaPdf(meeting);
  if (agenda !== null) {
    return client.documentUrl(agenda.templateId);
  }
  const [first] = meeting.documents;
  return first === undefined ? null : client.documentUrl(first.templateId);
}

export function projectScheduledPrimeGovMeeting(
  meeting: PrimeGovMeeting,
  config: PrimeGovSourceConfig,
  client: PrimeGovClient,
  resolveType: PlatformPolicy["meetingType"],
): ParsedMeeting {
  const agendaUrl = scheduledAgendaUrl(meeting, client);
  const videoUrl = meeting.videoUrl;
  const scheduledLinks: ScheduledMeetingLinks | null =
    agendaUrl === null && videoUrl === null
      ? null
      : Object.freeze({ agendaUrl, videoUrl });
  return finalizeParsedMeeting({
    jurisdiction: config.jurisdiction,
    bodySlug: config.bodySlug,
    platform: MeetingPlatform.PrimeGov,
    date: meetingDate(meeting),
    startTime: meeting.dateTime.slice(11, 16),
    location: meeting.location,
    meetingType: resolveType(meetingTypeEvidence(meeting)),
    name: meeting.title.trim(),
    agendaUrl: null,
    agendaExtractUrl: null,
    minutesUrl: null,
    videoUrl: null,
    platformKeys: [
      { keyType: PlatformKeyType.PrimeGovMeetingId, keyValue: String(meeting.id) },
    ],
    agendaItems: [],
    minutesText: null,
    unplacedDocuments: null,
    documentAccess: OPEN_DOWNLOAD_ACCESS,
    scheduled: true,
    scheduledLinks,
  });
}
