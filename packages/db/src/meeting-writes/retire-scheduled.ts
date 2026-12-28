import {
  requireMember,
  requireNullableCalendarDate,
  requireNumber,
  requireString,
} from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

export enum ScheduledRetirementReason {
  DatePassedNoPublishedFile = "date_passed_no_published_file",
  RemovedFromSourceListing = "removed_from_source_listing",
}

interface RetireScheduledMeetingsParams {
  readonly tenantId: string;
  readonly jurisdiction: string;
  readonly bodySlug: string;

  readonly localToday: string;

  readonly observedListingKeys: ReadonlySet<string> | null;
}

interface RetiredScheduledMeeting {
  readonly retirementId: number;
  readonly originalMeetingId: number;
  readonly date: string;
  readonly name: string;
  readonly reason: ScheduledRetirementReason;
}

export interface RetireScheduledMeetingsResult {
  readonly retiredCount: number;
  readonly retired: readonly RetiredScheduledMeeting[];
}

export async function retireScheduledMeetings(
  client: DbClient,
  params: RetireScheduledMeetingsParams,
): Promise<RetireScheduledMeetingsResult> {
  requireNullableCalendarDate(
    params.localToday,
    "retireScheduledMeetings: localToday",
  );
  const checkListing = params.observedListingKeys !== null;
  const listingMembers =
    params.observedListingKeys === null
      ? []
      : [...params.observedListingKeys];

  const result = await client.query(
    `WITH doomed AS (
       SELECT m.id,
              m.body_id,
              m.date,
              m.start_time,
              m.location,
              m.meeting_type,
              m.name,
              m.scraped_at,
              CASE
                WHEN m.date < $4::date THEN 'date_passed_no_published_file'
                ELSE 'removed_from_source_listing'
              END AS retired_reason
         FROM mtg_meetings m
         JOIN mtg_bodies b ON b.id = m.body_id
        WHERE b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND m.agenda_status = 'scheduled'
          AND m.is_primary = false
          AND m.agenda_url IS NULL
          AND m.agenda_extract_url IS NULL
          AND m.agenda_doc_id IS NULL
          AND m.minutes_url IS NULL
          AND m.minutes_vault_id IS NULL
          AND m.minutes_content IS NULL
          AND m.video_url IS NULL
          AND m.transcript_vault_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM mtg_agenda_items ai WHERE ai.meeting_id = m.id)
          AND NOT EXISTS (SELECT 1 FROM transcribe_jobs tj WHERE tj.meeting_id = m.id)
          AND NOT EXISTS (SELECT 1 FROM mtg_transcript_segments ts WHERE ts.meeting_id = m.id)
          AND (
            m.date < $4::date
            OR (
              $5::boolean
              AND m.date >= $4::date
              AND NOT EXISTS (
                SELECT 1
                  FROM mtg_platform_keys k
                 WHERE k.meeting_id = m.id
                   AND (k.key_type || ':' || k.key_value) = ANY($6::text[])
              )
            )
          )
          FOR UPDATE OF m
     ),
     with_keys AS (
       SELECT d.*,
              COALESCE(
                (SELECT jsonb_agg(
                          jsonb_build_object('key_type', k.key_type, 'key_value', k.key_value)
                          ORDER BY k.key_type, k.key_value
                        )
                   FROM mtg_platform_keys k
                  WHERE k.meeting_id = d.id),
                '[]'::jsonb
              ) AS platform_keys
         FROM doomed d
     ),
     logged AS (
       INSERT INTO mtg_scheduled_retirements (
         original_meeting_id, body_id, date, start_time, location,
         meeting_type, name, platform_keys, scheduled_at, retired_reason
       )
       SELECT w.id, w.body_id, w.date, w.start_time, w.location,
              w.meeting_type, w.name, w.platform_keys, w.scraped_at, w.retired_reason
         FROM with_keys w
        RETURNING id AS retirement_id,
                  original_meeting_id,
                  date::text AS date,
                  name,
                  retired_reason
     ),
     deleted AS (
       DELETE FROM mtg_meetings m
        USING logged l
        WHERE m.id = l.original_meeting_id
        RETURNING m.id
     )
     SELECT l.retirement_id,
            l.original_meeting_id,
            l.date,
            l.name,
            l.retired_reason
       FROM logged l
       JOIN deleted del ON del.id = l.original_meeting_id
      ORDER BY l.date ASC, l.original_meeting_id ASC`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      params.localToday,
      checkListing,
      listingMembers,
    ],
  );

  const retired = result.rows.map((row) =>
    Object.freeze({
      retirementId: requireNumber(
        row["retirement_id"],
        "mtg_scheduled_retirements.id",
      ),
      originalMeetingId: requireNumber(
        row["original_meeting_id"],
        "mtg_scheduled_retirements.original_meeting_id",
      ),
      date: requireString(row["date"], "mtg_scheduled_retirements.date"),
      name: requireString(row["name"], "mtg_scheduled_retirements.name"),
      reason: requireMember(
        row["retired_reason"],
        "mtg_scheduled_retirements.retired_reason",
        ScheduledRetirementReason,
      ),
    }),
  );

  return Object.freeze({
    retiredCount: retired.length,
    retired: Object.freeze(retired),
  });
}
