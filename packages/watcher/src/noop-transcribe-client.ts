import { randomUUID } from "node:crypto";
import type { TranscriberClient } from "@councilalerts/civic-sources";
import { TranscribeJobStatus } from "@councilalerts/shared";

export interface NoopTranscribeLogger {
  readonly info: (message: string) => void;
}

const DEFAULT_NOTICE =
  "TRANSCRIBE_API_URL is unset: meeting audio/video transcription is skipped.";

export function createNoopTranscriberClient(logger: NoopTranscribeLogger): TranscriberClient {
  let noticeLogged = false;

  function logNoticeOnce(): void {
    if (!noticeLogged) {
      noticeLogged = true;
      logger.info(DEFAULT_NOTICE);
    }
  }

  function makeSkippedJob(
    tenantId: string,
    title: string,
    source: string,
    watcherRunId: number | null,
  ) {
    const now = new Date().toISOString();
    return {
      jobId: randomUUID(),
      tenantId,
      status: TranscribeJobStatus.CompletedEmpty,
      title,
      source,
      meetingId: 0,
      language: "en",
      durationSeconds: 0,
      secondsDone: 0,
      transcriptId: null,
      error: DEFAULT_NOTICE,
      createdAt: now,
      startedAt: now,
      completedAt: now,
      visibleAt: now,
      workerId: null,
      watcherRunId,
      isNew: false,
      attemptCount: 1,
    };
  }

  return {
    submitJob: async (params) => {
      logNoticeOnce();
      return makeSkippedJob(
        params.tenantId,
        params.title,
        params.audioUrl,
        params.watcherRunId ?? null,
      );
    },
    submitUnavailable: async (params) => {
      logNoticeOnce();
      return makeSkippedJob(
        params.tenantId,
        params.title,
        params.bodySlug,
        params.watcherRunId ?? null,
      );
    },
    getJobStatus: async () => undefined,
  };
}
