import {
  assertLinkNotBlank,
  assertScheduledMeetingLinks,
  MeetingType,
  requireNullableNonBlankText,
  requireNullableWallClockTime,
} from "@councilalerts/civic-sources";
import { PlatformKeyType, toIsoDate } from "@councilalerts/shared";

import type {
  DbClient,
} from "../../_test_hooks.js";
import {
  _tryCrossPlatformDateMatch,
  _trySameNameDateMatch,
  lookupMeetingByPlatformKeys,
} from "./lookup.js";
import {
  resolveRecordingSitting,
  stampRecordingVideoUrl,
} from "./recording-sitting.js";
import {
  _CANCEL_CLOSED_PATTERN,
  _lockPrimaryElectionForBody,
  _readMtgMeetingById,
  _redesignatePrimaryForBodyDate,
} from "./read-and-primary.js";
import type {
  MtgMeeting,
} from "../../types/mtg-meeting.js";
import type {
  InsertMtgMeetingParams,
  MtgMeetingInsertResult,
} from "./types.js";
import {
  _insertNewMeeting,
  _updateMeetingDisplay,
  _writePlatformKeys,
} from "./write.js";

export async function insertMtgMeetingWithDedup(
  client: DbClient,
  params: InsertMtgMeetingParams,
): Promise<MtgMeetingInsertResult> {
  if (params.platformKeys.length === 0) {
    throw new Error(
      "insertMtgMeetingWithDedup: platformKeys must be non-empty — " +
        "a meeting cannot be written without declared provenance",
    );
  }

  assertLinkNotBlank(params.agendaUrl, "insertMtgMeetingWithDedup: agendaUrl");
  assertLinkNotBlank(params.agendaExtractUrl ?? null, "insertMtgMeetingWithDedup: agendaExtractUrl");
  assertLinkNotBlank(params.minutesUrl, "insertMtgMeetingWithDedup: minutesUrl");
  assertLinkNotBlank(params.videoUrl, "insertMtgMeetingWithDedup: videoUrl");
  requireNullableWallClockTime(params.startTime, "insertMtgMeetingWithDedup: startTime");
  requireNullableNonBlankText(params.location, "insertMtgMeetingWithDedup: location");
  assertScheduledMeetingLinks(
    params.scheduled,
    params.scheduledLinks,
    "insertMtgMeetingWithDedup",
  );
  if (params.scheduled) {
    if (params.date.length === 0) {
      throw new Error(
        "insertMtgMeetingWithDedup: scheduled meeting must carry a non-empty ISO date",
      );
    }
    if (params.meetingType === MeetingType.Cancelled) {
      throw new Error(
        "insertMtgMeetingWithDedup: scheduled meeting must not have meetingType 'cancelled'",
      );
    }
    if (
      params.agendaUrl !== null ||
      (params.agendaExtractUrl ?? null) !== null ||
      params.minutesUrl !== null ||
      params.videoUrl !== null
    ) {
      throw new Error(
        "insertMtgMeetingWithDedup: scheduled meeting must carry no published URLs",
      );
    }
  }

  await _lockPrimaryElectionForBody(client, params.bodyId);

  const resolved = await _resolveMeetingViaStrategies(client, params);

  await _redesignatePrimaryForBodyDate(client, params.bodyId, toIsoDate(resolved.meeting.date));

  const refreshed = await _readMtgMeetingById(client, resolved.meeting.id);
  return {
    meeting: refreshed,
    isNew: resolved.isNew,
  };
}

async function _adoptExistingMeeting(
  client: DbClient,
  meetingId: number,
  params: InsertMtgMeetingParams,
): Promise<MtgMeeting> {
  const updated = await _updateMeetingDisplay(client, meetingId, params);
  await _writePlatformKeys(client, meetingId, params.bodyId, params.platformKeys);
  await _redesignatePrimaryForBodyDate(client, params.bodyId, updated.previousDate);
  return updated.meeting;
}

async function _resolveMeetingViaStrategies(
  client: DbClient,
  params: InsertMtgMeetingParams,
): Promise<MtgMeetingInsertResult> {

  const matchedByKey = await lookupMeetingByPlatformKeys(
    client,
    params.tenantId,
    params.bodyId,
    params.platformKeys,
  );
  if (matchedByKey !== null) {
    return {
      meeting: await _adoptExistingMeeting(client, matchedByKey, params),
      isNew: false,
    };
  }

  const incomingIsYouTubeOnly = params.platformKeys.every(
    (k) => k.keyType === PlatformKeyType.YoutubeVideoId,
  );
  if (!params.scheduled && params.date.length > 0) {
    if (incomingIsYouTubeOnly) {
      if (!_CANCEL_CLOSED_PATTERN.test(params.name)) {
        const matchedBySitting = await resolveRecordingSitting(client, {
          tenantId: params.tenantId,
          bodyId: params.bodyId,
          date: params.date,
          meetingType: params.meetingType,
          name: params.name,
          ...(params.distinctFrom === undefined ? {} : { distinctFrom: params.distinctFrom }),
        });
        if (matchedBySitting !== null) {
          await stampRecordingVideoUrl(client, matchedBySitting, params.tenantId, params.videoUrl);
          await _writePlatformKeys(client, matchedBySitting, params.bodyId, params.platformKeys);
          return {
            meeting: await _readMtgMeetingById(client, matchedBySitting),
            isNew: false,
          };
        }
      }
    } else {
      const incomingKeyTypes = new Set(params.platformKeys.map((k) => k.keyType));
      const matchedByName = await _trySameNameDateMatch(client, params, incomingKeyTypes);
      if (matchedByName !== null) {
        return {
          meeting: await _adoptExistingMeeting(client, matchedByName, params),
          isNew: false,
        };
      }
      if (!_CANCEL_CLOSED_PATTERN.test(params.name)) {
        const matchedByDate = await _tryCrossPlatformDateMatch(client, params, incomingKeyTypes);
        if (matchedByDate !== null) {
          return {
            meeting: await _adoptExistingMeeting(client, matchedByDate, params),
            isNew: false,
          };
        }
      }
    }
  }

  const inserted = await _insertNewMeeting(client, params);
  await _writePlatformKeys(client, inserted.id, params.bodyId, params.platformKeys);
  return {
    meeting: inserted,
    isNew: true,
  };
}

