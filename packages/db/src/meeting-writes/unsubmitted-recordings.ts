import { requireNumber, requireString } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import type { KeyedRecording } from "./keyed-recording.js";

interface SelectUnsubmittedRecordingsParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly keyType: string;

  readonly floorDate: string | null;

  readonly keyedRecording: KeyedRecording;
}

export interface UnsubmittedRecording {

  readonly meetingId: number;

  readonly meetingDate: string;

  readonly meetingName: string;

  readonly videoUrl: string;

  readonly mediaKey: string;
}

export const UNSUBMITTED_RECORDINGS_SQL = `SELECT m.id           AS meeting_id,
            m.date::text   AS meeting_date,
            m.name         AS meeting_name,
            u.url          AS video_url,
            k.key_value    AS media_key
       FROM mtg_meetings m
       JOIN mtg_bodies b ON b.id = m.body_id
       JOIN LATERAL (
              SELECT pk.key_value
                FROM mtg_platform_keys pk
               WHERE pk.meeting_id = m.id
                 AND pk.key_type = $4::text
               ORDER BY pk.key_value
               LIMIT 1
            ) k ON true
      CROSS JOIN LATERAL (
              SELECT CASE WHEN $4::text = $6::text THEN $7::text || k.key_value
                          ELSE m.video_url END AS url
            ) u
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.agenda_status <> 'scheduled'
        AND u.url IS NOT NULL
        AND m.date <= current_date
        AND ($5::date IS NULL OR m.date >= $5::date)
        AND NOT EXISTS (SELECT 1 FROM transcribe_jobs j WHERE j.meeting_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM mtg_transcript_segments s WHERE s.meeting_id = m.id)
      ORDER BY m.date DESC, m.id DESC`;

export async function selectUnsubmittedRecordings(
  client: DbClient,
  params: SelectUnsubmittedRecordingsParams,
): Promise<readonly UnsubmittedRecording[]> {
  const result = await client.query(UNSUBMITTED_RECORDINGS_SQL, [
    params.tenantId,
    params.jurisdiction,
    params.bodySlug,
    params.keyType,
    params.floorDate,
    params.keyedRecording.keyType,
    params.keyedRecording.urlPrefix,
  ]);
  return Object.freeze(result.rows.map(decodeUnsubmittedRecordingRow));
}

export function decodeUnsubmittedRecordingRow(row: Readonly<Record<string, unknown>>): UnsubmittedRecording {
  return Object.freeze({
    meetingId: requireNumber(row["meeting_id"], "mtg_meetings.id"),
    meetingDate: requireString(row["meeting_date"], "mtg_meetings.date"),
    meetingName: requireString(row["meeting_name"], "mtg_meetings.name"),
    videoUrl: requireString(row["video_url"], "mtg_meetings.video_url"),
    mediaKey: requireString(row["media_key"], "mtg_platform_keys.key_value"),
  });
}
