import {
  countDistinctOwnerMeetings,
  findPlatformKeyOwners,
  formatProvenanceConflict,
  insertMtgAgendaItem,
  insertMtgAttachment,
  insertMtgMeetingWithDedup,
  insertSyntheticMinutesDocument,
  meetingCarriesKeyType,
  meetingHasNoAgendaItems,
  reconcileDeferredAttachments,
  reconcileMeetingCascade,
  recordSourceLists,
  resolveBodyId,
  stampParseRevision,
  AgendaStatus,
  updateAgendaStatus,
} from "@councilalerts/db";
import type {
  DbClient,
  ReconcileMeetingCascadeResult,
} from "@councilalerts/db";
import {
  MeetingType,
  type IngestionTier,
  type ParsedMeeting,
} from "@councilalerts/civic-sources";
import { type PlatformKeyType } from "@councilalerts/shared";
import type {
  PerMeetingIngested,
  PerMeetingProvenanceConflict,
} from "./types.js";

export class ScheduleTierNonScheduledMeetingError extends Error {
  readonly code = "SCHEDULE_TIER_NON_SCHEDULED_MEETING";
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly date: string;
  readonly meetingName: string;

  constructor(
    jurisdiction: string,
    bodySlug: string,
    date: string,
    meetingName: string,
  ) {
    super(
      `SCHEDULE_TIER_NON_SCHEDULED_MEETING: schedule-tier watcher cannot ingest ` +
        `non-scheduled meeting ${jurisdiction}.${bodySlug} ${date} ("${meetingName}")`,
    );
    this.name = "ScheduleTierNonScheduledMeetingError";
    this.jurisdiction = jurisdiction;
    this.bodySlug = bodySlug;
    this.date = date;
    this.meetingName = meetingName;
  }
}

export function assertMeetingAllowedForTier(
  meeting: ParsedMeeting,
  ingestionTier: IngestionTier | null,
): void {
  if (ingestionTier === "schedule" && !meeting.scheduled) {
    throw new ScheduleTierNonScheduledMeetingError(
      meeting.jurisdiction,
      meeting.bodySlug,
      meeting.date,
      meeting.name,
    );
  }
}

export async function processOneMeeting(
  client: DbClient,
  tenantId: string,
  meeting: ParsedMeeting,
  minutesDeferTo: PlatformKeyType | undefined,
  ingestionTier: IngestionTier | null,
  knownByStoredItemsWithEmptyParse: boolean,
  protectedNoticeUrls?: ReadonlySet<string>,
): Promise<PerMeetingIngested | PerMeetingProvenanceConflict> {
  assertMeetingAllowedForTier(meeting, ingestionTier);
  const bodyId = await resolveBodyId(
    client,
    tenantId,
    meeting.jurisdiction,
    meeting.bodySlug,
  );

  const owners = await findPlatformKeyOwners(
    client,
    tenantId,
    bodyId,
    meeting.platformKeys,
  );
  if (countDistinctOwnerMeetings(owners) > 1) {
    return {
      kind: "provenance-conflict",
      bodyId,
      owners,
      message: formatProvenanceConflict(bodyId, owners),
    };
  }

  const insertResult = await insertMtgMeetingWithDedup(client, {
    tenantId,
    bodyId,
    date: meeting.date,
    startTime: meeting.startTime,
    location: meeting.location,
    meetingType: meeting.meetingType,
    name: meeting.name,
    agendaUrl: meeting.agendaUrl,
    agendaExtractUrl: meeting.agendaExtractUrl,
    minutesUrl: meeting.minutesUrl,
    videoUrl: meeting.videoUrl,
    scheduled: meeting.scheduled,
    scheduledLinks: meeting.scheduledLinks,

    platformKeys: meeting.platformKeys,

    distinctFrom: meeting.distinctFrom,

    ...(minutesDeferTo === undefined ? {} : { minutesDeferTo }),

    ...(meeting.itemsDeferTo === null ? {} : { itemsDeferTo: meeting.itemsDeferTo }),
  });

  if (meeting.scheduled) {
    return {
      kind: "ingested",
      isNew: insertResult.isNew,
      meetingId: insertResult.meeting.id,
      agendaItemsInserted: 0,
      attachmentsInserted: 0,
      reconcile: null,
      syntheticMinutesWritten: false,
    };
  }

  const itemsDeferred = await meetingCarriesKeyType(client, insertResult.meeting.id, meeting.itemsDeferTo);

  if (!itemsDeferred) {
    await recordSourceLists(client, {
      tenantId,
      meetingId: insertResult.meeting.id,
      unplacedDocuments: meeting.unplacedDocuments,
      unservedDocuments: meeting.unservedDocuments,
    });
  }

  await stampParseRevision(client, {
    tenantId,
    meetingId: insertResult.meeting.id,
    platformKeys: meeting.platformKeys,
  });

  const minutesText = meeting.minutesText;
  const wroteSyntheticMinutes = minutesText !== null && minutesText.length > 0;
  if (wroteSyntheticMinutes) {

    const minutesSource = meeting.agendaUrl;
    if (minutesSource === null) {
      throw new Error(
        `parser emitted embedded minutesText for ${meeting.jurisdiction}.` +
          `${meeting.bodySlug} ${meeting.date} ("${meeting.name}") but left ` +
          `agendaUrl null, so the minutes have no recorded provenance. ` +
          `Embedded minutes are read FROM a meeting detail page; the ` +
          `parser must set agendaUrl to that page (see the provox ` +
          `orchestrator's buildMeetingDetailUrl call). Writing '' here is ` +
          `no longer possible — schema rejects an empty documents.source ` +
          `— and a synthesized pseudo-URL is banned by the ` +
          `no-pseudo-url-in-source-column guard.`,
      );
    }
    await insertSyntheticMinutesDocument(client, {
      tenantId,
      meetingId: insertResult.meeting.id,
      category: `${meeting.jurisdiction}.${meeting.bodySlug}.minutes`,
      title: `${meeting.name} — Minutes ${meeting.date}`,
      source: minutesSource,
      minutesText,
      meetingDate: meeting.date,
    });
  }

  let deferred: ReconcileMeetingCascadeResult | null = null;
  if (itemsDeferred && !knownByStoredItemsWithEmptyParse) {
    const written = await reconcileDeferredAttachments(client, {
      meetingId: insertResult.meeting.id,
      writtenBy: meeting.platform,
      parsedItems: meeting.agendaItems,
      ...(protectedNoticeUrls === undefined ? {} : { protectedNoticeUrls }),
    });
    deferred = Object.freeze({
      itemsInserted: 0,
      itemsUpdated: 0,
      itemsDeleted: 0,
      attachmentsInserted: written.attachmentsInserted,
      attachmentsUpdated: written.attachmentsUpdated,
      attachmentsDeleted: written.attachmentsDeleted,
    });
  }
  const shouldBackfillCascade =
    !itemsDeferred &&
    !insertResult.isNew &&
    meeting.agendaItems.length > 0 &&
    (await meetingHasNoAgendaItems(client, insertResult.meeting.id));

  const shouldReconcileCascade =
    !itemsDeferred &&
    !knownByStoredItemsWithEmptyParse &&
    !insertResult.isNew &&
    (meeting.agendaItems.length > 0 || meeting.meetingType === MeetingType.Cancelled) &&
    !shouldBackfillCascade;

  const shouldPromoteStatus =
    !insertResult.isNew && insertResult.meeting.agendaStatus === "pending";

  if (
    !insertResult.isNew &&
    !shouldBackfillCascade &&
    !shouldReconcileCascade &&
    !shouldPromoteStatus
  ) {
    return {
      kind: "ingested",
      isNew: false,
      meetingId: insertResult.meeting.id,
      agendaItemsInserted: 0,
      attachmentsInserted: 0,
      reconcile: deferred,
      syntheticMinutesWritten: wroteSyntheticMinutes,
    };
  }

  let attachmentCount = 0;
  const shouldRunCascade = insertResult.isNew || shouldBackfillCascade;

  if (shouldRunCascade) {
    for (const [position, agendaItem] of meeting.agendaItems.entries()) {
      const insertedItem = await insertMtgAgendaItem(client, {
        meetingId: insertResult.meeting.id,
        number: agendaItem.number,
        title: agendaItem.title,
        section: agendaItem.section,
        action: agendaItem.action,
        description: agendaItem.description,
        position,
      });
      for (const attachment of agendaItem.attachments) {
        await insertMtgAttachment(client, {
          agendaItemId: insertedItem.id,
          url: attachment.url,
          title: attachment.title,
          attachmentType: attachment.attachmentType,
          content: attachment.content,
          vaultDocId: attachment.vaultDocId,
          pages: attachment.pages,
          writtenBy: meeting.platform,
        });
        attachmentCount += 1;
      }
    }
  }

  let reconcile = deferred;
  if (shouldReconcileCascade) {
    reconcile = await reconcileMeetingCascade(client, {
      meetingId: insertResult.meeting.id,
      parsedItems: meeting.agendaItems,
      writtenBy: meeting.platform,
      ...(protectedNoticeUrls === undefined ? {} : { protectedNoticeUrls }),
    });
  }

  const willHaveItems = shouldRunCascade
    ? meeting.agendaItems.length > 0
    : !(await meetingHasNoAgendaItems(client, insertResult.meeting.id));

  await updateAgendaStatus(client, {
    tenantId,
    meetingId: insertResult.meeting.id,
    agendaStatus: willHaveItems ? AgendaStatus.Parsed : AgendaStatus.Empty,
  });

  return {
    kind: "ingested",
    isNew: insertResult.isNew,
    meetingId: insertResult.meeting.id,
    agendaItemsInserted: shouldRunCascade ? meeting.agendaItems.length : 0,
    attachmentsInserted: attachmentCount,
    reconcile,
    syntheticMinutesWritten: wroteSyntheticMinutes,
  };
}
