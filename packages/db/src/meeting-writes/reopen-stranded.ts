import { requireNumber, requireString } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

export const SETTLED_MEETING_SINCE_DAYS = 30;

export const NO_PROGRESS_GIVE_UP_DAYS = 7;

interface ReopenStrandedMeetingsParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly minMeetingAgeDays: number | null;

  readonly limit: number;

  readonly watcherId: number;
}

export interface ReopenedStrandedMeeting {

  readonly meetingId: number;

  readonly meetingDate: string;

  readonly strandedCount: number;
}

export async function reopenMeetingsWithStrandedAttachments(
  client: DbClient,
  params: ReopenStrandedMeetingsParams,
): Promise<readonly ReopenedStrandedMeeting[]> {
  const result = await client.query(
    `WITH stranded AS (
       SELECT m.id           AS meeting_id,
              m.date::text   AS meeting_date,
              m.name         AS meeting_name,
              count(*)::int  AS stranded_count
         FROM mtg_attachments att
         JOIN mtg_agenda_items ai ON ai.id = att.agenda_item_id
         JOIN mtg_meetings     m  ON m.id  = ai.meeting_id
         JOIN mtg_bodies       b  ON b.id  = m.body_id
        WHERE att.vault_doc_id IS NULL
          AND att.extract_disposition IS NULL
          AND (m.agenda_status = 'parsed'
               OR (m.agenda_status = 'pending'
                   AND EXISTS (
                     SELECT 1 FROM watcher_seen lock
                      WHERE lock.watcher_id = $6::int
                        AND lock.meeting_id = m.id
                        AND (lock.retry_eligible_after IS NULL
                             OR lock.retry_eligible_after > now())
                   )))
          AND ($4::int IS NULL
               OR m.date < (now() - ($4::int || ' days')::interval)::date)
          AND b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND NOT EXISTS (
            SELECT 1 FROM extract_jobs ej
             WHERE ej.tenant_id = b.tenant_id
               AND ej.source_canonical = canonicalize_meeting_url(att.url)
               AND ej.page_first IS NOT DISTINCT FROM att.page_first
               AND ej.page_last  IS NOT DISTINCT FROM att.page_last
          )
        GROUP BY m.id, m.date, m.name,
                 m.reopen_first_attempt_at, m.reopen_last_stranded_count
        HAVING m.reopen_first_attempt_at IS NULL
            OR m.reopen_last_stranded_count IS NULL
            OR count(*)::int < m.reopen_last_stranded_count
            OR m.reopen_first_attempt_at >
                 now() - ($7::int || ' days')::interval
        ORDER BY m.date DESC
        LIMIT $5
     ),
     reopened AS (
       UPDATE mtg_meetings
          SET agenda_status = 'pending',
              reopen_first_attempt_at =
                CASE
                  WHEN mtg_meetings.reopen_last_stranded_count IS NULL
                    OR stranded.stranded_count
                         < mtg_meetings.reopen_last_stranded_count
                  THEN now()
                  ELSE mtg_meetings.reopen_first_attempt_at
                END,
              reopen_last_stranded_count = stranded.stranded_count
         FROM stranded
        WHERE mtg_meetings.id = stranded.meeting_id
       RETURNING stranded.meeting_id,
                 stranded.meeting_date,
                 stranded.meeting_name,
                 stranded.stranded_count
     ),
     cleared AS (
       UPDATE watcher_seen ws
          SET retry_eligible_after = now(),
              last_failure_at = now()
         FROM stranded s
        WHERE ws.watcher_id = $6::int
          AND ws.meeting_id = s.meeting_id
       RETURNING ws.id
     )
     SELECT meeting_id, meeting_date, stranded_count
       FROM reopened
      ORDER BY meeting_date DESC, meeting_id DESC`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      params.minMeetingAgeDays,
      params.limit,
      params.watcherId,
      NO_PROGRESS_GIVE_UP_DAYS,
    ],
  );
  const out: ReopenedStrandedMeeting[] = [];
  for (const row of result.rows) {
    out.push({
      meetingId: requireNumber(row["meeting_id"], "mtg_meetings.id"),
      meetingDate: requireString(row["meeting_date"], "mtg_meetings.date"),
      strandedCount: requireNumber(
        row["stranded_count"],
        "stranded_count aggregate",
      ),
    });
  }
  return Object.freeze([...out]);
}
