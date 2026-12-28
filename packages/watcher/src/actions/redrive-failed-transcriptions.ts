import {
  OPEN_DOWNLOAD_ACCESS,
  SOURCE_REGISTRY,
  archiveFloorDateForWatcher,
  requireTranscriptionKeyType,
} from "@councilalerts/civic-sources";
import { PlatformKeyType, formatErrorChain } from "@councilalerts/shared";
import {
  selectFailedTranscriptionsForResubmit,
  selectUnsubmittedRecordings,
  withTenantTransaction,
} from "@councilalerts/db";
import type { FailedTranscriptionForResubmit, KeyedRecording, UnsubmittedRecording } from "@councilalerts/db";

import type { ParsedItem } from "../parsers/registry.js";
import { buildYouTubeWatchUrl } from "../parsers/youtube-channel.js";
import { requireActionBody } from "./action-body.js";
import { NO_ITEMS_HANDLED, bodyFailure } from "./item-failures.js";
import {
  TranscribeSubmitter,
  dispatchTranscribeItems,
  isNonTranscribableTitle,
} from "./transcribe-meeting/index.js";
import type {
  ItemsActionFn,
  RedriveFailedTranscriptionsActionResult,
} from "./types/index.js";

const _MAX_FAILED_JOBS_PER_MEETING = 3;

const _RETRY_AFTER_HOURS = 6;

const _KEYED_RECORDING: KeyedRecording = Object.freeze({
  keyType: PlatformKeyType.YoutubeVideoId,
  urlPrefix: buildYouTubeWatchUrl(""),
});

const _EMPTY_NUMBERS: readonly number[] = Object.freeze([]);

function _itemFor(meeting: FailedTranscriptionForResubmit | UnsubmittedRecording): ParsedItem {
  const videoPassword = "videoPassword" in meeting ? meeting.videoPassword : "";
  return Object.freeze({
    key: meeting.mediaKey,
    title: meeting.meetingName,
    url: meeting.videoUrl,
    publishedAt: meeting.meetingDate,
    metadata: Object.freeze(
      videoPassword.length > 0
        ? { meetingDate: meeting.meetingDate, videoPassword }
        : { meetingDate: meeting.meetingDate },
    ),
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

export const redriveFailedTranscriptionsAction: ItemsActionFn = async (
  input,
  ctx,
) => {
  const { jurisdiction, bodySlug } = requireActionBody(input.actionConfig);
  const keyType = requireTranscriptionKeyType(input.watcher);

  const selected = await withTenantTransaction(
    ctx.pool,
    input.watcher.tenantId,
    async (client) => {
      const failed = await selectFailedTranscriptionsForResubmit(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
        keyType,
        maxFailedJobs: _MAX_FAILED_JOBS_PER_MEETING,
        retryAfterHours: _RETRY_AFTER_HOURS,
        keyedRecording: _KEYED_RECORDING,
      });
      const unsubmitted = await selectUnsubmittedRecordings(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
        keyType,
        floorDate: archiveFloorDateForWatcher(SOURCE_REGISTRY, input.watcher.name),
        keyedRecording: _KEYED_RECORDING,
      });

      const fresh = unsubmitted.filter((meeting) => !isNonTranscribableTitle(meeting.meetingName));
      return [...failed, ...fresh];
    },
  );
  if (!selected.ok) {
    const failure = bodyFailure(
      `redrive_failed_transcriptions(${jurisdiction}.${bodySlug})`,
      formatErrorChain(new Error(selected.error)),
    );
    return Object.freeze({
      type: "redrive_failed_transcriptions",
      ...NO_ITEMS_HANDLED,
      failures: Object.freeze([failure]),
      candidateMeetingIds: _EMPTY_NUMBERS,
      resubmittedMeetingCount: 0,
    });
  }

  const meetings = selected.value;
  const dispatch = await dispatchTranscribeItems(
    { ...input, items: Object.freeze(meetings.map(_itemFor)) },
    ctx,
    TranscribeSubmitter.Redrive,
  );

  const failures = dispatch.failures.map((failure) =>
    bodyFailure(
      `redrive_failed_transcriptions ${keyType}=${String(failure.itemKey)} (${failure.itemTitle})`,
      failure.error,
    ),
  );

  const result: RedriveFailedTranscriptionsActionResult = {
    type: "redrive_failed_transcriptions",
    ...NO_ITEMS_HANDLED,
    jobIds: Object.freeze(dispatch.dispatched.map((d) => d.jobId)),
    failures: Object.freeze(failures),
    candidateMeetingIds: Object.freeze(meetings.map((m) => m.meetingId)),
    resubmittedMeetingCount: dispatch.dispatched.length,
  };
  return Object.freeze(result);
};
