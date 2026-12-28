import { requireBoolean, requireNumber, requireString } from "@councilalerts/shared";
import type { DbClient } from "../_test_hooks.js";
import { _requireFirstRow } from "./_row-mapping.js";

export interface SameDayNoticeAttachTarget {

  readonly primaryMeetingId: number | null;

  readonly alreadyHeld: boolean;
}

interface GetSameDayNoticeAttachTargetParams {
  readonly tenantId: string;
  readonly bodyId: number;
  readonly date: string;
  readonly url: string | null;
}

export async function getSameDayNoticeAttachTarget(
  client: DbClient,
  params: GetSameDayNoticeAttachTargetParams,
): Promise<SameDayNoticeAttachTarget> {
  const result = await client.query(
    `SELECT
       (SELECT m.id
          FROM mtg_meetings m
          JOIN mtg_bodies b ON b.id = m.body_id
         WHERE b.tenant_id = $1::uuid
           AND m.body_id = $2::int
           AND m.date = $3::date
           AND m.is_primary = true
           AND m.agenda_status <> 'scheduled'
         ORDER BY m.id ASC
         LIMIT 1) AS primary_meeting_id,
       CASE
         WHEN $4::text IS NULL THEN false
         ELSE EXISTS (
           SELECT 1
             FROM mtg_meetings m
             JOIN mtg_bodies b ON b.id = m.body_id
             JOIN mtg_agenda_items ai ON ai.meeting_id = m.id
             JOIN mtg_attachments ma ON ma.agenda_item_id = ai.id
            WHERE b.tenant_id = $1::uuid
              AND m.body_id = $2::int
              AND m.date = $3::date
              AND m.agenda_status <> 'scheduled'
              AND ma.url = $4::text
         )
       END AS already_held`,
    [params.tenantId, params.bodyId, params.date, params.url],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `getSameDayNoticeAttachTarget(body=${String(params.bodyId)}, date=${params.date})`,
  );
  const primaryRaw = row["primary_meeting_id"];
  const primaryMeetingId =
    primaryRaw === null
      ? null
      : requireNumber(primaryRaw, "getSameDayNoticeAttachTarget.primary_meeting_id");
  const alreadyHeld = requireBoolean(
    row["already_held"],
    "getSameDayNoticeAttachTarget.already_held",
  );
  return Object.freeze({ primaryMeetingId, alreadyHeld });
}

export interface UnheldListedNoticeCandidate {
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly date: string;
  readonly url: string;

  readonly platformKeys: readonly string[];
}

export function unheldListedNoticeKey(
  jurisdiction: string,
  bodySlug: string,
  date: string,
  url: string,
): string {
  return `${jurisdiction}\n${bodySlug}\n${date}\n${url}`;
}

interface FindUnheldListedNoticesParams {
  readonly tenantId: string;
  readonly candidates: readonly UnheldListedNoticeCandidate[];
}

export async function findUnheldListedNoticesWithPrimary(
  client: DbClient,
  params: FindUnheldListedNoticesParams,
): Promise<ReadonlySet<string>> {
  if (params.candidates.length === 0) {
    return Object.freeze(new Set<string>());
  }
  const payload = JSON.stringify(
    params.candidates.map((c) => ({
      jurisdiction: c.jurisdiction,
      body_slug: c.bodySlug,
      meeting_date: c.date,
      url: c.url,
      platform_keys: c.platformKeys,
    })),
  );
  const result = await client.query(
    `WITH cand AS (
       SELECT jurisdiction, body_slug, meeting_date, url, platform_keys
         FROM jsonb_to_recordset($2::jsonb) AS x(
           jurisdiction text,
           body_slug text,
           meeting_date date,
           url text,
           platform_keys text[]
         )
     )
     SELECT DISTINCT c.jurisdiction,
            c.body_slug,
            c.meeting_date::text AS meeting_date,
            c.url
       FROM cand c
       JOIN mtg_bodies b
         ON b.tenant_id = $1::uuid
        AND b.jurisdiction = c.jurisdiction
        AND b.slug = c.body_slug
      WHERE EXISTS (
              SELECT 1
                FROM mtg_meetings m
               WHERE m.body_id = b.id
                 AND m.date = c.meeting_date
                 AND m.is_primary = true
                 AND m.agenda_status <> 'scheduled'
            )
        AND NOT EXISTS (
              SELECT 1
                FROM mtg_meetings m
                JOIN mtg_agenda_items ai ON ai.meeting_id = m.id
                JOIN mtg_attachments ma ON ma.agenda_item_id = ai.id
               WHERE m.body_id = b.id
                 AND m.date = c.meeting_date
                 AND m.agenda_status <> 'scheduled'
                 AND ma.url = c.url
            )
        AND NOT EXISTS (
              SELECT 1
                FROM mtg_platform_keys k
                JOIN mtg_agenda_items ai ON ai.meeting_id = k.meeting_id
               WHERE k.body_id = b.id
                 AND (k.key_type || ':' || k.key_value) = ANY(c.platform_keys)
            )`,
    [params.tenantId, payload],
  );
  const keys = new Set<string>();
  for (const row of result.rows) {
    keys.add(
      unheldListedNoticeKey(
        requireString(row["jurisdiction"], "unheldListedNotices.jurisdiction"),
        requireString(row["body_slug"], "unheldListedNotices.body_slug"),
        requireString(row["meeting_date"], "unheldListedNotices.meeting_date"),
        requireString(row["url"], "unheldListedNotices.url"),
      ),
    );
  }
  return Object.freeze(keys);
}

export interface StoredAgendaItemsKeyCandidate {
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly keyType: string;
  readonly keyValue: string;
}

export function storedAgendaItemsKeyMember(
  jurisdiction: string,
  bodySlug: string,
  keyType: string,
  keyValue: string,
): string {
  return `${jurisdiction}\n${bodySlug}\n${keyType}:${keyValue}`;
}

interface FindPlatformKeysWithStoredAgendaItemsParams {
  readonly tenantId: string;
  readonly candidates: readonly StoredAgendaItemsKeyCandidate[];
}

export async function findPlatformKeysWithStoredAgendaItems(
  client: DbClient,
  params: FindPlatformKeysWithStoredAgendaItemsParams,
): Promise<ReadonlySet<string>> {
  if (params.candidates.length === 0) {
    return Object.freeze(new Set<string>());
  }
  const jurisdictions: string[] = [];
  const bodySlugs: string[] = [];
  const keyTypes: string[] = [];
  const keyValues: string[] = [];
  for (const c of params.candidates) {
    jurisdictions.push(c.jurisdiction);
    bodySlugs.push(c.bodySlug);
    keyTypes.push(c.keyType);
    keyValues.push(c.keyValue);
  }
  const result = await client.query(
    `WITH req(jurisdiction, body_slug, key_type, key_value) AS (
       SELECT * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[])
     )
     SELECT DISTINCT r.jurisdiction, r.body_slug, r.key_type, r.key_value
       FROM req r
       JOIN mtg_bodies b
         ON b.tenant_id = $1::uuid
        AND b.jurisdiction = r.jurisdiction
        AND b.slug = r.body_slug
       JOIN mtg_platform_keys k
         ON k.body_id = b.id
        AND k.key_type = r.key_type
        AND k.key_value = r.key_value
      WHERE EXISTS (
              SELECT 1 FROM mtg_agenda_items ai WHERE ai.meeting_id = k.meeting_id
            )`,
    [params.tenantId, jurisdictions, bodySlugs, keyTypes, keyValues],
  );
  const found = new Set<string>();
  for (const row of result.rows) {
    found.add(
      storedAgendaItemsKeyMember(
        requireString(row["jurisdiction"], "storedAgendaItemsKeys.jurisdiction"),
        requireString(row["body_slug"], "storedAgendaItemsKeys.body_slug"),
        requireString(row["key_type"], "storedAgendaItemsKeys.key_type"),
        requireString(row["key_value"], "storedAgendaItemsKeys.key_value"),
      ),
    );
  }
  return Object.freeze(found);
}
