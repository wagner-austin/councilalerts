import {
  GranicusAgendaHost,
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
} from "@councilalerts/civic-sources";
import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import { expandLaserficheFolderLinks } from "../../../clients/laserfiche-portal/folder-links.js";
import { withLaserficheEntryParts } from "../../../clients/laserfiche-portal/entry-parts.js";
import type { LaserficheEntryPartsReader } from "../../../clients/laserfiche-portal/entry-parts.js";
import type { LaserficheFolderReader } from "../../../clients/laserfiche-portal/folder-links.js";
import type { MeetingListEntry } from "../../../clients/granicus/meeting-list-walker.js";
import type { MinutesApprovalSource, ParsedAgendaItem } from "@councilalerts/civic-sources";
import type { MeetingDraft, MeetingTypeEvidence, PlatformPolicy } from "../platform-adapter.js";
import {
  MeetingPlatform,
  type PlatformKey,
  type PlatformKeyType,
} from "@councilalerts/shared";

import type { GranicusClient } from "../../../clients/granicus/client.js";
import type { ResolvedAgenda } from "../../../clients/granicus/resolved-agenda.js";
import type { MeetingMinutes, MinutesHostRead } from "../hosted-minutes.js";
import { filterCrossEventAttachments, granicusListedFiles } from "./cross-event.js";
import { splitApprovalReports } from "./minutes-approvals.js";

export async function resolveEntry(
  entry: MeetingListEntry,
  client: GranicusClient,
  jurisdiction: string,
  bodySlug: string,
  agendaHost: GranicusAgendaHost,
  minutesApprovals: MinutesApprovalSource | null,
  meetingMinutes: MeetingMinutes,
  host: Pick<MinutesHostRead<MeetingListEntry>, "printedMinutes" | "documentAccessFor">,
  readFolder: LaserficheFolderReader,
  entryParts: LaserficheEntryPartsReader,
  itemsDeferTo: PlatformKeyType | null,
  keysOf: (entry: MeetingListEntry, eventId: string | null) => readonly PlatformKey[],
  policy: PlatformPolicy,
): Promise<MeetingDraft> {
  let effectiveEventId = entry.eventId;
  if (effectiveEventId === null && entry.clipId !== null) {
    const resolvedId = await client.resolveEventIdFromClip(entry.clipId);
    if (resolvedId.length > 0) {
      effectiveEventId = resolvedId;
    }
  }

  const resolved: ResolvedAgenda =
    agendaHost === GranicusAgendaHost.Questys
      ? await client.resolveQuestysHostedAgenda(entry.agendaUrl)
      : agendaHost === GranicusAgendaHost.OnBase
        ? await client.resolveOnBaseHostedAgenda(entry.agendaUrl)
        : await client.resolveAgendaItems(effectiveEventId, entry.agendaUrl);

  const ownItems = filterCrossEventAttachments(
    resolved.items,
    effectiveEventId,
    entry.clipId,
  );

  const approvalItems =
    minutesApprovals === null ? ownItems : await splitApprovalReports(ownItems, minutesApprovals, client);

  const expandedItems = await expandLaserficheFolderLinks(approvalItems, readFolder);

  const filteredItems: readonly ParsedAgendaItem[] =
    resolved.presentation && entry.name !== ""
      ? [{ number: "", title: entry.name, section: null, action: null, description: null, attachments: [] }]
      : expandedItems;
  const typeEvidence: MeetingTypeEvidence = {
    name: entry.name,
    declared: null,
    cancelled: entry.meetingType === MeetingType.Cancelled,
    printedNotice: printedMeetingEvidence({
      items: filteredItems,
      notice: resolved.notice,
      sitting: resolved.sitting,
    }),
    comment: null,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: bodySlug.replaceAll("-", " "),
  };
  const meetingType = policy.meetingType(typeEvidence);

  const recorded =
    filteredItems.length === 0 && entry.minutesUrl === null && host.printedMinutes !== null && meetingType !== MeetingType.Cancelled
      ? host.printedMinutes(entry.date, meetingType)
      : null;
  const agendaItems = recorded === null ? filteredItems : await recorded;

  const minutesUrl = meetingMinutes(entry.minutesUrl, entry.date, meetingType);
  const meeting: MeetingDraft["meeting"] = {
    jurisdiction,
    bodySlug,
    platform: MeetingPlatform.Granicus,
    date: entry.date,
    startTime: entry.startTime,

    location: null,
    name: entry.name,
    agendaUrl: entry.agendaUrl,
    agendaExtractUrl: resolved.extractableAgendaUrl,
    minutesUrl,
    videoUrl: entry.videoUrl,
    platformKeys: keysOf(entry, effectiveEventId),
    agendaItems,
    minutesText: null,

    unplacedDocuments: resolved.documents === null ? null : resolved.unplacedTitles,

    documentAccess: host.documentAccessFor(minutesUrl, OPEN_DOWNLOAD_ACCESS),
    itemsDeferTo,
    unservedDocuments: [],
    distinctFrom: [],
    videoPassword: "",
    scheduled: false,
    scheduledLinks: null,
  };

  return {
    meeting,
    typeEvidence,
    listedFiles: granicusListedFiles(resolved.documents, resolved.items, effectiveEventId, entry.clipId, entry.agendaUrl),
    afterFinalize: (finalized) => withLaserficheEntryParts(finalized, entryParts),
  };
}
