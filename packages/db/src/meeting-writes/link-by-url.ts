import { MINUTES_CONTENT_RULE_VERSION, MinutesContentReason } from "@councilalerts/civic-sources";
import { requireNumber } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

export interface LinkMtgResult {
  readonly linkedCount: number;
  readonly linkedIds: readonly number[];
}

interface LinkMtgAttachmentsByUrlParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;
}

export async function linkMtgAttachmentsByUrl(
  client: DbClient,
  params: LinkMtgAttachmentsByUrlParams,
): Promise<LinkMtgResult> {
  const result = await client.query(
    `WITH open_link AS (
       SELECT att.id        AS attachment_id,
              b.tenant_id   AS tenant_id,
              b.jurisdiction AS jurisdiction,
              canonicalize_meeting_url(
                coalesce(att.recovery_url, att.url)
              )             AS url_canonical,
              att.page_first AS page_first,
              att.page_last  AS page_last
         FROM mtg_attachments att
         JOIN mtg_agenda_items ai ON ai.id = att.agenda_item_id
         JOIN mtg_meetings     m  ON m.id  = ai.meeting_id
         JOIN mtg_bodies       b  ON b.id  = m.body_id
        WHERE b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND (
            att.vault_doc_id IS NULL
            OR NOT EXISTS (
              SELECT 1
                FROM documents cur
               WHERE cur.id = att.vault_doc_id
                 AND canonicalize_meeting_url(cur.source) =
                     canonicalize_meeting_url(
                       coalesce(att.recovery_url, att.url)
                     )
                 AND cur.source_page_first IS NOT DISTINCT FROM att.page_first
                 AND cur.source_page_last  IS NOT DISTINCT FROM att.page_last
            )
          )
     ),
     doc_candidate AS (
       SELECT o.attachment_id,
              d.id         AS doc_id,
              0            AS arm,
              d.created_at AS candidate_at
         FROM open_link o
         JOIN documents d ON d.tenant_id = o.tenant_id
                         AND d.category LIKE o.jurisdiction || '.%'
                         AND canonicalize_meeting_url(d.source) = o.url_canonical
                         AND d.source_page_first IS NOT DISTINCT FROM o.page_first
                         AND d.source_page_last  IS NOT DISTINCT FROM o.page_last
     ),
     job_candidate AS (
       SELECT o.attachment_id,
              ej.document_id AS doc_id,
              1              AS arm,
              ej.created_at  AS candidate_at
         FROM open_link o
         JOIN extract_jobs ej ON ej.tenant_id = o.tenant_id
                             AND ej.status = 'completed'
                             AND ej.document_id IS NOT NULL
                             AND ej.category LIKE o.jurisdiction || '.%'
                             AND ej.source_canonical = o.url_canonical
                             AND ej.page_first IS NOT DISTINCT FROM o.page_first
                             AND ej.page_last  IS NOT DISTINCT FROM o.page_last
     ),
     candidate AS (
       SELECT DISTINCT ON (attachment_id)
              attachment_id,
              doc_id
         FROM (
           SELECT * FROM doc_candidate
           UNION ALL
           SELECT * FROM job_candidate
         ) unioned
        ORDER BY attachment_id, arm ASC, candidate_at DESC
     )
     UPDATE mtg_attachments
        SET vault_doc_id = candidate.doc_id,
            extract_disposition = NULL,
            attachment_type = mtg_attachment_kind(mtg_attachments.attachment_type, candidate.doc_id)
       FROM candidate
      WHERE mtg_attachments.id = candidate.attachment_id
        AND mtg_attachments.vault_doc_id IS DISTINCT FROM candidate.doc_id
     RETURNING mtg_attachments.id`,
    [params.tenantId, params.jurisdiction, params.bodySlug],
  );
  const linkedIds: number[] = [];
  for (const row of result.rows) {
    linkedIds.push(requireNumber(row["id"], "mtg_attachments.id"));
  }
  return {
    linkedCount: linkedIds.length,
    linkedIds: Object.freeze([...linkedIds]),
  };
}

export interface LinkMtgMinutesByUrlParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;
}

export async function linkMtgMinutesByUrl(
  client: DbClient,
  params: LinkMtgMinutesByUrlParams,
): Promise<LinkMtgResult> {
  const result = await client.query(
    `WITH open_link AS (
       SELECT m.id           AS meeting_id,
              b.tenant_id    AS tenant_id,
              b.jurisdiction AS jurisdiction,
              canonicalize_meeting_url(m.minutes_url) AS url_canonical
         FROM mtg_meetings m
         JOIN mtg_bodies   b ON b.id = m.body_id
        WHERE m.minutes_url  IS NOT NULL
          AND b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND (
            m.minutes_vault_id IS NULL
            OR NOT EXISTS (
              SELECT 1
                FROM documents cur
               WHERE cur.id = m.minutes_vault_id
                 AND canonicalize_meeting_url(cur.source) =
                     canonicalize_meeting_url(m.minutes_url)
            )
          )
     ),
     doc_candidate AS (
       SELECT o.meeting_id,
              d.id         AS doc_id,
              0            AS arm,
              d.created_at AS candidate_at
         FROM open_link o
         JOIN documents d ON d.tenant_id = o.tenant_id
                         AND d.category LIKE o.jurisdiction || '.%'
                         AND canonicalize_meeting_url(d.source) = o.url_canonical
     ),
     job_candidate AS (
       SELECT o.meeting_id,
              ej.document_id AS doc_id,
              1              AS arm,
              ej.created_at  AS candidate_at
         FROM open_link o
         JOIN extract_jobs ej ON ej.tenant_id = o.tenant_id
                             AND ej.status = 'completed'
                             AND ej.document_id IS NOT NULL
                             AND ej.category LIKE o.jurisdiction || '.%'
                             AND ej.source_canonical = o.url_canonical
     ),
     candidate AS (
       SELECT DISTINCT ON (meeting_id)
              meeting_id,
              doc_id
         FROM (
           SELECT * FROM doc_candidate
           UNION ALL
           SELECT * FROM job_candidate
         ) unioned
        ORDER BY meeting_id, arm ASC, candidate_at DESC
     )
     UPDATE mtg_meetings
        SET minutes_vault_id = candidate.doc_id
       FROM candidate
      WHERE mtg_meetings.id = candidate.meeting_id
        AND mtg_meetings.minutes_vault_id IS DISTINCT FROM candidate.doc_id
        AND NOT EXISTS (
          SELECT 1
            FROM document_minutes_checks c
            JOIN documents d ON d.id = c.document_id AND d.tenant_id = c.tenant_id
           WHERE c.document_id = candidate.doc_id
             AND c.tenant_id = $1::uuid
             AND c.meeting_date = mtg_meetings.date
             AND c.content_revision = d.content_revision
             AND c.content_hash = d.content_hash
             AND c.page_count = d.page_count
             AND c.rule_version = $4::int
             AND c.reason = $5::text
        )
        AND (
          (mtg_meetings.minutes_vault_id IS NULL
           AND (
             NOT document_minutes_verified(candidate.doc_id, mtg_meetings.date)
             OR document_minutes_sitting_grade(
               candidate.doc_id, mtg_meetings.body_id, mtg_meetings.date, mtg_meetings.meeting_type
             ) >= 2
           ))
          OR (
            mtg_meetings.minutes_vault_id IS NOT NULL
            AND document_minutes_sitting_grade(
              candidate.doc_id, mtg_meetings.body_id, mtg_meetings.date, mtg_meetings.meeting_type
            ) >= 2
            AND document_minutes_sitting_grade(
              candidate.doc_id, mtg_meetings.body_id, mtg_meetings.date, mtg_meetings.meeting_type
            ) >= document_minutes_sitting_grade(
              mtg_meetings.minutes_vault_id, mtg_meetings.body_id, mtg_meetings.date, mtg_meetings.meeting_type
            )
          )
        )
     RETURNING mtg_meetings.id`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      MINUTES_CONTENT_RULE_VERSION,
      MinutesContentReason.Agenda,
    ],
  );
  const linkedIds: number[] = [];
  for (const row of result.rows) {
    linkedIds.push(requireNumber(row["id"], "mtg_meetings.id"));
  }
  return {
    linkedCount: linkedIds.length,
    linkedIds: Object.freeze([...linkedIds]),
  };
}

export async function clearRejectedMinutesForBody(
  client: DbClient,
  params: LinkMtgMinutesByUrlParams,
): Promise<void> {
  await client.query(
    `UPDATE mtg_meetings m
        SET minutes_vault_id = NULL
       FROM mtg_bodies b
      WHERE b.id = m.body_id
        AND b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.minutes_vault_id IS NOT NULL
        AND (
          (
            m.agenda_status <> 'scheduled'
            AND document_minutes_sitting_grade(
              m.minutes_vault_id, m.body_id, m.date, m.meeting_type
            ) = 1
          )
          OR EXISTS (
            SELECT 1
              FROM document_minutes_checks c
              JOIN documents d ON d.id = c.document_id AND d.tenant_id = c.tenant_id
             WHERE c.document_id = m.minutes_vault_id
               AND c.tenant_id = b.tenant_id
               AND c.meeting_date = m.date
               AND c.content_revision = d.content_revision
               AND c.content_hash = d.content_hash
               AND c.page_count = d.page_count
               AND c.rule_version = $4::int
               AND c.reason = $5::text
          )
        )`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      MINUTES_CONTENT_RULE_VERSION,
      MinutesContentReason.Agenda,
    ],
  );
}
