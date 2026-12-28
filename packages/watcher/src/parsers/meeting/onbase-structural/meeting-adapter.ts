import { makeHeadersDownloadAccess } from "@councilalerts/civic-sources";
import { MeetingPlatform, PlatformKeyType, STEALTH_USER_AGENT } from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";
import type { OnBaseAgendaResolution } from "../../../clients/onbase/agenda-items.js";
import type { ListedPlatformFile, ListedPlatformFiles, MeetingDraft } from "../platform-adapter.js";
import type { OnBaseMeetingRaw } from "./pure-helpers.js";

const ONBASE_DOCUMENT_ACCESS = makeHeadersDownloadAccess({
  "User-Agent": STEALTH_USER_AGENT,
});

function onbaseListedFiles(
  raw: OnBaseMeetingRaw,
  resolution: OnBaseAgendaResolution | null,
): ListedPlatformFiles {
  if (resolution !== null && resolution.unplaced === null) {
    return { kind: "failed", sourceUrl: raw.agendaViewUrl, reason: "source_document_list_unread" };
  }
  const files: ListedPlatformFile[] = [
    ...(raw.agendaDownloadUrl === null
      ? []
      : [{
        kind: "raw" as const,
        file: {
          url: raw.agendaDownloadUrl,
          classificationUrl: raw.agendaDownloadUrl,
          title: raw.agendaFilename ?? "Agenda",
          pages: null,
          downloadAccess: ONBASE_DOCUMENT_ACCESS,
        },
      }]),
    ...(raw.minutesDownloadUrl === null
      ? []
      : [{
        kind: "raw" as const,
        file: {
          url: raw.minutesDownloadUrl,
          classificationUrl: raw.minutesDownloadUrl,
          title: "Minutes",
          pages: null,
          downloadAccess: ONBASE_DOCUMENT_ACCESS,
        },
      }]),
    ...(resolution === null
      ? []
      : resolution.items.flatMap((item) =>
        item.attachments.map((file): ListedPlatformFile => ({ kind: "parsed", file })),
      )),
  ];
  return { kind: "read", files, omissions: [] };
}

export function buildOnBaseMeetingDraft(
  raw: OnBaseMeetingRaw,
  jurisdiction: string,
  bodySlug: string,
  resolution: OnBaseAgendaResolution | null,
  bodyLabel?: string,
): MeetingDraft {
  const platformKeys: PlatformKey[] = [
    { keyType: PlatformKeyType.OnbaseMtgId, keyValue: String(raw.meetingId) },
  ];
  return {
    meeting: {
      jurisdiction,
      bodySlug,
      platform: MeetingPlatform.Onbase,
      date: raw.meetingDate,
      startTime: null,
      location: null,
      name: raw.meetingName,
      agendaUrl: raw.agendaViewUrl,
      agendaExtractUrl: raw.agendaDownloadUrl,
      minutesUrl: raw.minutesDownloadUrl,
      videoUrl: null,
      platformKeys: Object.freeze(platformKeys),
      agendaItems: resolution === null ? Object.freeze([]) : resolution.items,
      minutesText: null,
      unplacedDocuments: resolution === null ? null : resolution.unplaced,
      unservedDocuments: [],
      itemsDeferTo: null,
      distinctFrom: [],
      documentAccess: ONBASE_DOCUMENT_ACCESS,
      videoPassword: "",
      scheduled: false,
      scheduledLinks: null,
    },
    typeEvidence: {
      name: raw.meetingName,
      declared: raw.meetingTypeName ?? null,
      cancelled: false,
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: bodyLabel ?? null,
      bodyName: null,
    },
    listedFiles: onbaseListedFiles(raw, resolution),
    afterFinalize: null,
  };
}
