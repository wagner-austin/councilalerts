import {
  POISON_PILL_ERROR_TEMPLATE,
  requireNumber,
  requireString,
} from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import type { KeyedRecording } from "./keyed-recording.js";

interface SelectFailedTranscriptionsForResubmitParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly keyType: string;

  readonly maxFailedJobs: number;

  readonly retryAfterHours: number;

  readonly keyedRecording: KeyedRecording;
}

export interface FailedTranscriptionForResubmit {

  readonly meetingId: number;

  readonly meetingDate: string;

  readonly meetingName: string;

  readonly videoUrl: string;

  readonly mediaKey: string;

  readonly videoPassword: string;

  readonly failedJobs: number;
}

export const POISON_PILL_ERROR_LIKE = `${POISON_PILL_ERROR_TEMPLATE.slice(
  0,
  POISON_PILL_ERROR_TEMPLATE.indexOf("{"),
)}%`;

export const FAILED_TRANSCRIPTION_RESUBMIT_SQL = `WITH job AS MATERIALIZED (
       SELECT j.meeting_id,
              j.status,
              j.error,
              j.video_password,
              j.created_at,
              coalesce(j.completed_at, j.created_at) AS ended_at,
              rk.key_value                           AS recording_key
         FROM transcribe_jobs j
         JOIN mtg_meetings m ON m.id = j.meeting_id
         JOIN mtg_bodies   b ON b.id = m.body_id
         LEFT JOIN mtg_platform_keys rk
                ON rk.meeting_id = j.meeting_id
               AND rk.key_type   = $8::text
               AND j.source      = $9::text || rk.key_value
        WHERE j.tenant_id    = $1::uuid
          AND b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND m.agenda_status <> 'scheduled'
     ),
     mine AS MATERIALIZED (
       SELECT job.*,
              row_number() OVER (
                PARTITION BY meeting_id, recording_key ORDER BY created_at DESC
              ) AS recency
         FROM job
        WHERE (recording_key IS NOT NULL) = ($4::text = $8::text)
     ),
     tally AS (
       SELECT meeting_id,
              recording_key,
              (count(*) FILTER (WHERE status = 'failed'))::int
                                                         AS failed_jobs,
              bool_or(status = 'failed' AND error LIKE $5::text)
                                                         AS poisoned
         FROM mine
        GROUP BY meeting_id, recording_key
     )
     SELECT m.id                                          AS meeting_id,
            m.date::text                                  AS meeting_date,
            m.name                                        AS meeting_name,
            coalesce($9::text || n.recording_key, m.video_url) AS video_url,
            k.key_value                                   AS media_key,
            coalesce(n.video_password, '')                AS video_password,
            t.failed_jobs                                 AS failed_jobs
       FROM mine n
       JOIN tally t             ON t.meeting_id = n.meeting_id
                               AND t.recording_key IS NOT DISTINCT FROM n.recording_key
       JOIN mtg_meetings m      ON m.id = n.meeting_id
       JOIN mtg_platform_keys k ON k.meeting_id = m.id
                               AND k.key_type = $4::text
                               AND k.key_value = coalesce(n.recording_key, k.key_value)
      WHERE n.recency = 1
        AND n.status = 'failed'
        AND NOT t.poisoned
        AND t.failed_jobs < $6::int
        AND n.ended_at < now() - ($7::int * interval '1 hour')
        AND coalesce($9::text || n.recording_key, m.video_url) IS NOT NULL
      ORDER BY n.ended_at DESC, m.date DESC, m.id DESC`;

export async function selectFailedTranscriptionsForResubmit(
  client: DbClient,
  params: SelectFailedTranscriptionsForResubmitParams,
): Promise<readonly FailedTranscriptionForResubmit[]> {
  const result = await client.query(FAILED_TRANSCRIPTION_RESUBMIT_SQL, [
    params.tenantId,
    params.jurisdiction,
    params.bodySlug,
    params.keyType,
    POISON_PILL_ERROR_LIKE,
    params.maxFailedJobs,
    params.retryAfterHours,
    params.keyedRecording.keyType,
    params.keyedRecording.urlPrefix,
  ]);
  return Object.freeze(
    result.rows.map((row) =>
      Object.freeze({
        meetingId: requireNumber(row["meeting_id"], "mtg_meetings.id"),
        meetingDate: requireString(row["meeting_date"], "mtg_meetings.date"),
        meetingName: requireString(row["meeting_name"], "mtg_meetings.name"),
        videoUrl: requireString(row["video_url"], "mtg_meetings.video_url"),
        mediaKey: requireString(row["media_key"], "mtg_platform_keys.key_value"),
        videoPassword: requireString(
          row["video_password"],
          "transcribe_jobs.video_password",
        ),
        failedJobs: requireNumber(row["failed_jobs"], "failed transcribe_jobs"),
      }),
    ),
  );
}
