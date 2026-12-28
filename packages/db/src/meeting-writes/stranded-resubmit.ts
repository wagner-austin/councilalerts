import { requirePageSpan, type PageSpan } from "@councilalerts/civic-sources";
import { requireNumber, requireString } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import { withStatementTimeout } from "../statement-timeout.js";

export const STRANDED_RESUBMIT_STATEMENT_TIMEOUT_MS = 60_000;

interface SelectStrandedAttachmentsForResubmitParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly minMeetingAgeDays: number;

  readonly limit: number;
}

export interface StrandedAttachmentForResubmit {

  readonly attachmentId: number;

  readonly url: string;

  readonly downloadUrl: string;

  readonly rawTitle: string;

  readonly pages: PageSpan | null;

  readonly meetingDate: string;

  readonly meetingName: string;

  readonly agendaItemNumber: string;
}

export const STRANDED_RESUBMIT_SQL = `WITH candidate AS MATERIALIZED (
       SELECT att.id                        AS attachment_id,
              att.url                       AS url,
              coalesce(att.recovery_url, att.url)
                                            AS download_url,
              canonicalize_meeting_url(att.url)
                                            AS url_canonical,
              canonicalize_meeting_url(
                coalesce(att.recovery_url, att.url)
              )                             AS download_canonical,
              att.title                     AS raw_title,
              att.page_first                AS page_first,
              att.page_last                 AS page_last,
              m.date                        AS meeting_date,
              m.name                        AS meeting_name,
              coalesce(ai.number, '')       AS agenda_item_number
         FROM mtg_attachments att
         JOIN mtg_agenda_items ai ON ai.id = att.agenda_item_id
         JOIN mtg_meetings     m  ON m.id  = ai.meeting_id
         JOIN mtg_bodies       b  ON b.id  = m.body_id
        WHERE att.vault_doc_id IS NULL
          AND att.extract_disposition IS NULL
          AND b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND m.date < (now() - ($4::int || ' days')::interval)::date
     )
     SELECT c.attachment_id,
            c.url,
            c.download_url,
            c.raw_title,
            c.page_first,
            c.page_last,
            c.meeting_date::text AS meeting_date,
            c.meeting_name,
            c.agenda_item_number
       FROM candidate c
      WHERE NOT EXISTS (
              SELECT 1 FROM extract_jobs ej
               WHERE ej.tenant_id        = $1::uuid
                 AND ej.source_canonical = c.url_canonical
                 AND ej.page_first IS NOT DISTINCT FROM c.page_first
                 AND ej.page_last  IS NOT DISTINCT FROM c.page_last
            )
        AND NOT EXISTS (
              SELECT 1 FROM extract_jobs ej
               WHERE ej.tenant_id        = $1::uuid
                 AND ej.source_canonical = c.download_canonical
                 AND ej.page_first IS NOT DISTINCT FROM c.page_first
                 AND ej.page_last  IS NOT DISTINCT FROM c.page_last
            )
      ORDER BY c.meeting_date ASC, c.attachment_id ASC
      LIMIT $5`;

export async function selectStrandedAttachmentsForResubmit(
  client: DbClient,
  params: SelectStrandedAttachmentsForResubmitParams,
): Promise<readonly StrandedAttachmentForResubmit[]> {
  const result = await withStatementTimeout(
    client,
    STRANDED_RESUBMIT_STATEMENT_TIMEOUT_MS,
    () =>
      client.query(STRANDED_RESUBMIT_SQL, [
        params.tenantId,
        params.jurisdiction,
        params.bodySlug,
        params.minMeetingAgeDays,
        params.limit,
      ]),
  );
  const out: StrandedAttachmentForResubmit[] = [];
  for (const row of result.rows) {
    out.push(
      Object.freeze({
        attachmentId: requireNumber(row["attachment_id"], "mtg_attachments.id"),
        url: requireString(row["url"], "mtg_attachments.url"),
        downloadUrl: requireString(
          row["download_url"],
          "mtg_attachments.recovery_url|url",
        ),
        rawTitle: requireString(row["raw_title"], "mtg_attachments.title"),
        pages: row["page_first"] === null && row["page_last"] === null
          ? null
          : requirePageSpan(
            requireNumber(row["page_first"], "mtg_attachments.page_first"),
            requireNumber(row["page_last"], "mtg_attachments.page_last"),
            "mtg_attachments.page_first..page_last",
          ),
        meetingDate: requireString(row["meeting_date"], "mtg_meetings.date"),
        meetingName: requireString(row["meeting_name"], "mtg_meetings.name"),
        agendaItemNumber: requireString(
          row["agenda_item_number"],
          "mtg_agenda_items.number",
        ),
      }),
    );
  }
  return Object.freeze([...out]);
}
