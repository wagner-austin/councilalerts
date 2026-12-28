import { AttachmentKind } from "@councilalerts/civic-sources";
import { requireString } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

const STAFF_REPORT_DOC_TYPE = "staff-report";

const MINUTES_DOC_TYPE = "minutes";

interface LinkDocumentRoleCategoriesForBodyParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;
}

export interface LinkDocumentRoleCategoriesResult {

  readonly linkedCount: number;

  readonly linkedDocumentIds: readonly string[];

  readonly unlinkedCount: number;

  readonly unlinkedDocumentIds: readonly string[];
}

export async function linkDocumentRoleCategoriesForBody(
  client: DbClient,
  params: LinkDocumentRoleCategoriesForBodyParams,
): Promise<LinkDocumentRoleCategoriesResult> {
  const result = await client.query(
    `WITH body AS (
       SELECT id, tenant_id, jurisdiction, slug
         FROM mtg_bodies
        WHERE tenant_id    = $1::uuid
          AND jurisdiction = $2::text
          AND slug         = $3::text
     ),
     role_doc AS (
       SELECT att.vault_doc_id AS doc_id, $5::text AS doc_type
         FROM body b
         JOIN mtg_meetings     m   ON m.body_id          = b.id
         JOIN mtg_agenda_items ai  ON ai.meeting_id      = m.id
         JOIN mtg_attachments  att ON att.agenda_item_id = ai.id
        WHERE att.vault_doc_id    IS NOT NULL
          AND att.attachment_type = $4::text
       UNION
       SELECT m.minutes_vault_id, $6::text
         FROM body b
         JOIN mtg_meetings m ON m.body_id = b.id
        WHERE m.minutes_vault_id IS NOT NULL
     )
     INSERT INTO document_category_links (document_id, category)
     SELECT d.id, dc.slug
       FROM role_doc rd
       CROSS JOIN body b
       JOIN documents d ON d.id        = rd.doc_id
                       AND d.tenant_id = b.tenant_id
       JOIN document_categories dc
         ON dc.slug = b.jurisdiction || '.' || b.slug || '.' || rd.doc_type
      WHERE d.category <> dc.slug
        AND NOT EXISTS (
              SELECT 1
                FROM document_category_links existing
               WHERE existing.document_id = d.id
                 AND existing.category    = dc.slug
            )
     ON CONFLICT DO NOTHING
     RETURNING document_id::text`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      AttachmentKind.StaffReport,
      STAFF_REPORT_DOC_TYPE,
      MINUTES_DOC_TYPE,
    ],
  );
  const linkedDocumentIds: string[] = [];
  for (const row of result.rows) {
    linkedDocumentIds.push(
      requireString(row["document_id"], "document_category_links.document_id"),
    );
  }
  const unlinkedDocumentIds = await unlinkUnheldMinutes(client, params);
  return {
    linkedCount: linkedDocumentIds.length,
    linkedDocumentIds: Object.freeze([...linkedDocumentIds]),
    unlinkedCount: unlinkedDocumentIds.length,
    unlinkedDocumentIds: Object.freeze(unlinkedDocumentIds),
  };
}

const UNLINKED_DOCUMENT_ID = "unlinked_document_id";

async function unlinkUnheldMinutes(
  client: DbClient,
  params: LinkDocumentRoleCategoriesForBodyParams,
): Promise<string[]> {
  const result = await client.query(
    `WITH body AS (
       SELECT id, tenant_id
         FROM mtg_bodies
        WHERE tenant_id    = $1::uuid
          AND jurisdiction = $2::text
          AND slug         = $3::text
     ),
     gone AS (
       DELETE FROM document_category_links l
        USING body b, documents d
        WHERE l.category  = $2::text || '.' || $3::text || '.' || $4::text
          AND d.id        = l.document_id
          AND d.tenant_id = b.tenant_id
          AND NOT EXISTS (
                SELECT 1 FROM mtg_meetings m
                 WHERE m.body_id = b.id AND m.minutes_vault_id = d.id
              )
          AND NOT EXISTS (
                SELECT 1 FROM extract_jobs j
                 WHERE j.tenant_id = b.tenant_id AND j.document_id = d.id AND j.category = l.category
              )
       RETURNING l.document_id
     )
     SELECT document_id::text AS unlinked_document_id FROM gone ORDER BY document_id`,
    [params.tenantId, params.jurisdiction, params.bodySlug, MINUTES_DOC_TYPE],
  );
  return result.rows.map((row) => requireString(row[UNLINKED_DOCUMENT_ID], UNLINKED_DOCUMENT_ID));
}
