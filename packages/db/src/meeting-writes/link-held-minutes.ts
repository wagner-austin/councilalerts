import { MINUTES_CONTENT_RULE_VERSION, MinutesContentReason } from "@councilalerts/civic-sources";
import { requireNumber } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import type { LinkMtgMinutesByUrlParams, LinkMtgResult } from "./link-by-url.js";

export async function linkHeldMinutesForBody(
  client: DbClient,
  params: LinkMtgMinutesByUrlParams,
): Promise<LinkMtgResult> {
  const result = await client.query(
    `WITH candidate AS (
       SELECT DISTINCT ON (m.id)
              m.id AS meeting_id,
              d.id AS doc_id
         FROM mtg_meetings m
         JOIN mtg_bodies b ON b.id = m.body_id
         JOIN documents d ON d.tenant_id = b.tenant_id
                         AND d.category = b.jurisdiction || '.' || b.slug || '.minutes'
                         AND d.minutes_rule_version = $4::int
         JOIN document_minutes_checks c ON c.document_id = d.id
                                       AND c.tenant_id = d.tenant_id
                                       AND c.meeting_date = m.date
                                       AND c.content_revision = d.content_revision
                                       AND c.content_hash = d.content_hash
                                       AND c.page_count = d.page_count
                                       AND c.rule_version = $4::int
                                       AND c.reason = $5::text
        WHERE b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND m.minutes_vault_id IS NULL
          AND m.agenda_status <> 'scheduled'
          AND m.meeting_type  <> 'cancelled'
          AND m.date < CURRENT_DATE
          AND document_minutes_sitting_grade(
                d.id, m.body_id, m.date, m.meeting_type
              ) = 3
          AND NOT EXISTS (
            SELECT 1
              FROM mtg_meetings linked
             WHERE linked.minutes_vault_id = d.id
          )
          AND NOT EXISTS (
            SELECT 1
              FROM mtg_meetings sib
             WHERE sib.body_id = m.body_id
               AND sib.date    = m.date
               AND sib.id     <> m.id
               AND sib.agenda_status <> 'scheduled'
               AND sib.meeting_type  <> 'cancelled'
               AND (
                 sib.minutes_vault_id IS NOT NULL
                 OR document_minutes_sitting_grade(
                      d.id, sib.body_id, sib.date, sib.meeting_type
                    ) = 3
               )
          )
        ORDER BY m.id, d.created_at DESC, d.id DESC
     )
     UPDATE mtg_meetings
        SET minutes_vault_id = candidate.doc_id
       FROM candidate
      WHERE mtg_meetings.id = candidate.meeting_id
        AND mtg_meetings.minutes_vault_id IS NULL
     RETURNING mtg_meetings.id`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      MINUTES_CONTENT_RULE_VERSION,
      MinutesContentReason.Verified,
    ],
  );
  const linkedIds: number[] = [];
  for (const row of result.rows) {
    linkedIds.push(requireNumber(row["id"], "mtg_meetings.id"));
  }
  return {
    linkedCount: linkedIds.length,
    linkedIds: Object.freeze(linkedIds),
  };
}
