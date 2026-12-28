import { requireString } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

interface LinkDocumentCategoriesForBodyParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;
}

interface LinkDocumentCategoriesResult {

  readonly linkedCount: number;

  readonly linkedDocumentIds: readonly string[];
}

export async function linkDocumentCategoriesForBody(
  client: DbClient,
  params: LinkDocumentCategoriesForBodyParams,
): Promise<LinkDocumentCategoriesResult> {
  const result = await client.query(
    `WITH body AS (
       SELECT id, tenant_id, jurisdiction, slug
         FROM mtg_bodies
        WHERE tenant_id    = $1::uuid
          AND jurisdiction = $2::text
          AND slug         = $3::text
     ),
     body_doc AS (
       SELECT att.vault_doc_id AS doc_id
         FROM body b
         JOIN mtg_meetings     m  ON m.body_id         = b.id
         JOIN mtg_agenda_items ai ON ai.meeting_id     = m.id
         JOIN mtg_attachments  att ON att.agenda_item_id = ai.id
        WHERE att.vault_doc_id IS NOT NULL
       UNION
       SELECT m.minutes_vault_id
         FROM body b
         JOIN mtg_meetings m ON m.body_id = b.id
        WHERE m.minutes_vault_id IS NOT NULL
       UNION
       SELECT m.transcript_vault_id
         FROM body b
         JOIN mtg_meetings m ON m.body_id = b.id
        WHERE m.transcript_vault_id IS NOT NULL
       UNION
       SELECT m.agenda_doc_id
         FROM body b
         JOIN mtg_meetings m ON m.body_id = b.id
        WHERE m.agenda_doc_id IS NOT NULL
       UNION
       SELECT mad.document_id
         FROM body b
         JOIN mtg_meetings m ON m.body_id = b.id
         JOIN mtg_meeting_agenda_docs mad ON mad.meeting_id = m.id
     )
     INSERT INTO document_category_links (document_id, category)
     SELECT d.id, dc.slug
       FROM body_doc bd
       CROSS JOIN body b
       JOIN documents d ON d.id        = bd.doc_id
                       AND d.tenant_id = b.tenant_id
       JOIN document_categories dc
         ON dc.slug = b.jurisdiction || '.' || b.slug || '.'
                      || split_part(d.category, '.', 3)
      WHERE d.category <> dc.slug
        AND NOT EXISTS (
              SELECT 1
                FROM document_category_links existing
               WHERE existing.document_id = d.id
                 AND existing.category    = dc.slug
            )
     ON CONFLICT DO NOTHING
     RETURNING document_id::text`,
    [params.tenantId, params.jurisdiction, params.bodySlug],
  );
  const linkedDocumentIds: string[] = [];
  for (const row of result.rows) {
    linkedDocumentIds.push(
      requireString(row["document_id"], "document_category_links.document_id"),
    );
  }
  return {
    linkedCount: linkedDocumentIds.length,
    linkedDocumentIds: Object.freeze([...linkedDocumentIds]),
  };
}
