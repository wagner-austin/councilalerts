import { MINUTES_CONTENT_RULE_VERSION } from "@councilalerts/civic-sources";
import { requireString } from "@councilalerts/shared";
import type { DbClient } from "../_test_hooks.js";
import {
  clearRejectedMinutesForBody,
  type LinkMtgMinutesByUrlParams,
} from "../meeting-writes/link-by-url.js";
import { validateDocumentMinutes } from "./minutes-validation.js";

export async function validateMinutesForBody(
  client: DbClient,
  params: LinkMtgMinutesByUrlParams,
): Promise<number> {
  const claims = await client.query(
    `WITH claims AS (
       SELECT d.id, d.meeting_date AS date
         FROM documents d
        WHERE d.tenant_id = $1::uuid
          AND d.category = $2 || '.' || $3 || '.minutes'
          AND d.meeting_date IS NOT NULL
       UNION
       SELECT d.id, m.date
         FROM mtg_bodies b JOIN mtg_meetings m ON m.body_id = b.id
         JOIN documents d ON d.id = m.minutes_vault_id AND d.tenant_id = b.tenant_id
        WHERE b.tenant_id = $1::uuid AND b.jurisdiction = $2 AND b.slug = $3
       UNION
       SELECT d.id, d.meeting_date
         FROM documents d JOIN document_category_links l ON l.document_id = d.id
        WHERE d.tenant_id = $1::uuid AND l.category = $2 || '.' || $3 || '.minutes'
          AND d.meeting_date IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM mtg_meetings m WHERE m.minutes_vault_id = d.id)
     )
     SELECT claim.id::text AS id, claim.date::text AS date
       FROM claims claim JOIN documents d ON d.id = claim.id
      WHERE NOT EXISTS (
        SELECT 1 FROM document_minutes_checks c
         WHERE c.document_id = d.id AND c.tenant_id = d.tenant_id
           AND c.meeting_date = claim.date AND c.content_revision = d.content_revision
           AND c.content_hash = d.content_hash AND c.page_count = d.page_count
           AND c.rule_version = $4::int
      )
      ORDER BY claim.id, claim.date`,
    [params.tenantId, params.jurisdiction, params.bodySlug, MINUTES_CONTENT_RULE_VERSION],
  );
  const refreshed = new Set<string>();
  for (const row of claims.rows) {
    const documentId = requireString(row["id"], "minutes claim document");
    if (refreshed.has(documentId)) continue;
    await validateDocumentMinutes(client, {
      tenantId: params.tenantId,
      documentId,
      meetingDate: requireString(row["date"], "minutes claim date"),
    });
    refreshed.add(documentId);
  }
  await clearRejectedMinutesForBody(client, params);
  return claims.rows.length;
}
