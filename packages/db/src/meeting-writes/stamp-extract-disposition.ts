import { requireNumber } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

export enum AttachmentExtractDisposition {
  IneligibleType = "ineligible_type",
  IneligibleUrl = "ineligible_url",
  WithdrawnAtSource = "withdrawn_at_source",
}

interface StampAttachmentExtractDispositionParams {

  readonly tenantId: string;

  readonly url: string;

  readonly disposition: AttachmentExtractDisposition;
}

export async function stampAttachmentExtractDisposition(
  client: DbClient,
  params: StampAttachmentExtractDispositionParams,
): Promise<number> {
  const result = await client.query(
    `UPDATE mtg_attachments att
        SET extract_disposition = $3::text
       FROM mtg_agenda_items ai
       JOIN mtg_meetings m ON m.id = ai.meeting_id
       JOIN mtg_bodies   b ON b.id = m.body_id
      WHERE ai.id = att.agenda_item_id
        AND b.tenant_id = $1::uuid
        AND att.canonical_url = canonicalize_meeting_url($2::text)
        AND att.vault_doc_id IS NULL
        AND att.recovery_url IS NULL
        AND att.extract_disposition IS DISTINCT FROM $3::text
      RETURNING att.id`,
    [params.tenantId, params.url, params.disposition],
  );
  return requireNumber(result.rows.length, "stamped attachment row count");
}
