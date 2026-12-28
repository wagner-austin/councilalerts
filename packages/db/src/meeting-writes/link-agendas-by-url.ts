import { requireNumber, requireString, requireUuid } from "@councilalerts/shared";
import type { PlatformKeyType } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import type { LinkMtgResult } from "./link-by-url.js";

interface AgendaBodyScopeParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;
}

export interface UnlinkedAgendaDoc {
  readonly documentId: string;
  readonly source: string;
}

export interface AgendaPlatformKeyHint {
  readonly documentId: string;
  readonly keyType: PlatformKeyType;
  readonly keyValue: string;
}

export interface AgendaQueryParamHint {
  readonly documentId: string;
  readonly paramName: string;
  readonly paramValue: string;
}

export interface AgendaAttachmentPrefixHint {
  readonly documentId: string;
  readonly prefix: string;
}

export interface AgendaLinkHintsInput {
  readonly platformKeys: readonly AgendaPlatformKeyHint[];
  readonly agendaUrlQueryParams: readonly AgendaQueryParamHint[];
  readonly attachmentUrlPrefixes: readonly AgendaAttachmentPrefixHint[];
}

interface LinkMtgAgendasByUrlParams extends AgendaBodyScopeParams {

  readonly hints: AgendaLinkHintsInput;
}

export async function readUnlinkedAgendaDocsForBody(
  client: DbClient,
  params: AgendaBodyScopeParams,
): Promise<readonly UnlinkedAgendaDoc[]> {
  const result = await client.query(
    `SELECT d.id::text AS id,
            d.source
       FROM documents d
       JOIN mtg_bodies b
         ON b.tenant_id = d.tenant_id
        AND d.category  = b.jurisdiction || '.' || b.slug || '.agenda'
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND d.source <> ''
        AND d.source_page_first IS NULL
        AND d.source_page_last  IS NULL
        AND NOT EXISTS (
          SELECT 1
            FROM mtg_meeting_agenda_docs mad
           WHERE mad.document_id = d.id
        )
      ORDER BY d.created_at DESC, d.id DESC`,
    [params.tenantId, params.jurisdiction, params.bodySlug],
  );
  const docs: UnlinkedAgendaDoc[] = [];
  for (const row of result.rows) {
    docs.push(
      Object.freeze({
        documentId: requireUuid(row["id"], "documents.id"),
        source: requireString(row["source"], "documents.source"),
      }),
    );
  }
  return Object.freeze(docs);
}

export async function linkMtgAgendasByUrl(
  client: DbClient,
  params: LinkMtgAgendasByUrlParams,
): Promise<LinkMtgResult> {
  const pkDocIds = params.hints.platformKeys.map((h) => h.documentId);
  const pkKeyTypes = params.hints.platformKeys.map((h) => h.keyType);
  const pkKeyValues = params.hints.platformKeys.map((h) => h.keyValue);
  const qpDocIds = params.hints.agendaUrlQueryParams.map((h) => h.documentId);
  const qpNames = params.hints.agendaUrlQueryParams.map((h) => h.paramName);
  const qpValues = params.hints.agendaUrlQueryParams.map((h) => h.paramValue);
  const fpDocIds = params.hints.attachmentUrlPrefixes.map((h) => h.documentId);
  const fpPrefixes = params.hints.attachmentUrlPrefixes.map((h) => h.prefix);

  const result = await client.query(
    `WITH body_row AS (
       SELECT id,
              tenant_id,
              jurisdiction,
              slug,
              jurisdiction || '.' || slug || '.agenda' AS agenda_category
         FROM mtg_bodies
        WHERE tenant_id    = $1::uuid
          AND jurisdiction = $2::text
          AND slug         = $3::text
     ),
     hint_platform_keys AS (
       SELECT doc_id, key_type, key_value
         FROM unnest($4::uuid[], $5::text[], $6::text[]) AS t(doc_id, key_type, key_value)
     ),
     hint_query_params AS (
       SELECT doc_id, param_name, param_value
         FROM unnest($7::uuid[], $8::text[], $9::text[]) AS t(doc_id, param_name, param_value)
     ),
     hint_attachment_prefixes AS (
       SELECT doc_id, prefix
         FROM unnest($10::uuid[], $11::text[]) AS t(doc_id, prefix)
     ),
     seed_existing AS (
       SELECT m.id            AS meeting_id,
              m.agenda_doc_id AS doc_id
         FROM mtg_meetings m
         JOIN body_row b ON b.id = m.body_id
        WHERE m.agenda_doc_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
              FROM mtg_meeting_agenda_docs mad
             WHERE mad.meeting_id  = m.id
               AND mad.document_id = m.agenda_doc_id
          )
     ),
     open_link AS (
       SELECT m.id           AS meeting_id,
              b.tenant_id    AS tenant_id,
              b.jurisdiction AS jurisdiction,
              canonicalize_meeting_url(
                coalesce(m.agenda_extract_url, m.agenda_url)
              )              AS url_canonical
         FROM mtg_meetings m
         JOIN body_row b ON b.id = m.body_id
        WHERE m.agenda_status <> 'scheduled'
          AND coalesce(m.agenda_extract_url, m.agenda_url) IS NOT NULL
          AND (
            m.agenda_doc_id IS NULL
            OR NOT EXISTS (
              SELECT 1
                FROM documents cur
               WHERE cur.id = m.agenda_doc_id
                 AND canonicalize_meeting_url(cur.source) =
                     canonicalize_meeting_url(
                       coalesce(m.agenda_extract_url, m.agenda_url)
                     )
                 AND cur.source_page_first IS NULL
                 AND cur.source_page_last  IS NULL
            )
            OR NOT EXISTS (
              SELECT 1
                FROM mtg_meeting_agenda_docs mad
               WHERE mad.meeting_id  = m.id
                 AND mad.document_id = m.agenda_doc_id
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
                         AND d.source_page_first IS NULL
                         AND d.source_page_last  IS NULL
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
                             AND ej.page_first IS NULL
                             AND ej.page_last  IS NULL
     ),
     tier0 AS (
       SELECT DISTINCT ON (meeting_id)
              meeting_id,
              doc_id,
              0            AS tier,
              candidate_at AS created_at
         FROM (
           SELECT * FROM doc_candidate
           UNION ALL
           SELECT * FROM job_candidate
         ) unioned
        ORDER BY meeting_id, arm ASC, candidate_at DESC, doc_id DESC
     ),
     unlinked_agenda_docs AS MATERIALIZED (
       SELECT d.id AS doc_id,
              d.tenant_id,
              d.source,
              d.meeting_date,
              d.created_at,
              b.id AS body_id,
              split_part(d.source, '?', 1) AS base_url,
              (
                SELECT ej.metadata_json::jsonb ->> 'meetingName'
                  FROM extract_jobs ej
                 WHERE ej.tenant_id = d.tenant_id
                   AND ej.source = d.source
                   AND ej.document_id = d.id
                   AND ej.metadata_json LIKE '{%'
                 ORDER BY ej.created_at DESC
                 LIMIT 1
              ) AS job_meeting_name
         FROM documents d
         JOIN body_row b
           ON b.tenant_id = d.tenant_id
          AND d.category  = b.agenda_category
        WHERE d.source <> ''
          AND d.source_page_first IS NULL
          AND d.source_page_last  IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM mtg_meeting_agenda_docs mad WHERE mad.document_id = d.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM seed_existing se WHERE se.doc_id = d.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM tier0 t WHERE t.doc_id = d.id
          )
     ),
     tier1_to_4 AS (
       SELECT resolved.meeting_id,
              resolved.doc_id,
              1 AS tier,
              resolved.created_at
         FROM (
           SELECT u.doc_id,
                  u.created_at,
                  COALESCE(
                    -- Tier 1: exact platform key match from caller-supplied typed hints.
                    (SELECT CASE WHEN count(DISTINCT k.meeting_id) = 1 THEN min(k.meeting_id) END
                       FROM mtg_platform_keys k
                       JOIN mtg_meetings m
                         ON m.id = k.meeting_id
                        AND m.agenda_status <> 'scheduled'
                       JOIN hint_platform_keys h
                         ON h.doc_id    = u.doc_id
                        AND h.key_type  = k.key_type
                        AND h.key_value = k.key_value
                      WHERE k.body_id = u.body_id),
                    -- Tier 2a: unique exact query-parameter match against mtg_meetings.agenda_url on (body, date).
                    (SELECT CASE WHEN count(DISTINCT m.id) = 1 THEN min(m.id) END
                       FROM mtg_meetings m
                       JOIN hint_query_params qp ON qp.doc_id = u.doc_id
                      WHERE m.body_id = u.body_id
                        AND m.date = u.meeting_date
                        AND m.agenda_status <> 'scheduled'
                        AND m.agenda_url IS NOT NULL
                        AND EXISTS (
                          SELECT 1
                            FROM regexp_split_to_table(
                                   split_part(split_part(m.agenda_url, '#', 1), '?', 2),
                                   '&'
                                 ) AS kv
                           WHERE kv = qp.param_name || '=' || qp.param_value
                        )),
                    -- Tier 2b: unique query-stripped base URL match when agenda_extract_url is NULL.
                    (SELECT CASE WHEN count(*) = 1 THEN min(m.id) END
                       FROM mtg_meetings m
                      WHERE m.body_id = u.body_id
                        AND m.date = u.meeting_date
                        AND m.agenda_status <> 'scheduled'
                        AND m.agenda_extract_url IS NULL
                        AND m.agenda_url IS NOT NULL
                        AND split_part(m.agenda_url, '?', 1) = u.base_url),
                    -- Tier 3: unique attachment URL equality or caller-supplied folder prefix on (body, date).
                    (SELECT CASE WHEN count(DISTINCT m.id) = 1 THEN min(m.id) END
                       FROM mtg_meetings m
                       JOIN mtg_agenda_items ai ON ai.meeting_id = m.id
                       JOIN mtg_attachments att ON att.agenda_item_id = ai.id
                      WHERE m.body_id = u.body_id
                        AND m.date = u.meeting_date
                        AND m.agenda_status <> 'scheduled'
                        AND (
                          att.url = u.source
                          OR EXISTS (
                            SELECT 1
                              FROM hint_attachment_prefixes fp
                             WHERE fp.doc_id = u.doc_id
                               AND position(fp.prefix IN att.url) > 0
                          )
                        )),
                    -- Tier 4: unique exact (body, date, extract_jobs.metadata_json->>'meetingName').
                    (SELECT CASE WHEN count(*) = 1 THEN min(m.id) END
                       FROM mtg_meetings m
                      WHERE m.body_id = u.body_id
                        AND m.date = u.meeting_date
                        AND m.agenda_status <> 'scheduled'
                        AND u.job_meeting_name IS NOT NULL
                        AND lower(btrim(m.name)) = lower(btrim(u.job_meeting_name)))
                  ) AS meeting_id
             FROM unlinked_agenda_docs u
         ) resolved
        WHERE resolved.meeting_id IS NOT NULL
     ),
     all_links AS MATERIALIZED (
       SELECT meeting_id, doc_id, tier, created_at FROM tier0
       UNION ALL
       SELECT meeting_id, doc_id, tier, created_at FROM tier1_to_4
     ),
     recorded AS (
       INSERT INTO mtg_meeting_agenda_docs (meeting_id, document_id)
       SELECT DISTINCT meeting_id, doc_id
         FROM (
           SELECT meeting_id, doc_id FROM seed_existing
           UNION ALL
           SELECT meeting_id, doc_id FROM all_links
         ) to_record
       ON CONFLICT DO NOTHING
       RETURNING meeting_id
     ),
     primary_agenda AS (
       SELECT DISTINCT ON (meeting_id)
              meeting_id,
              doc_id,
              tier
         FROM all_links
        ORDER BY meeting_id, tier ASC, created_at DESC, doc_id DESC
     ),
     updated_meetings AS (
       UPDATE mtg_meetings
          SET agenda_doc_id = primary_agenda.doc_id
         FROM primary_agenda
        WHERE mtg_meetings.id = primary_agenda.meeting_id
          AND (
            (primary_agenda.tier = 0 AND mtg_meetings.agenda_doc_id IS DISTINCT FROM primary_agenda.doc_id)
            OR (primary_agenda.tier > 0 AND mtg_meetings.agenda_doc_id IS NULL)
          )
       RETURNING mtg_meetings.id AS meeting_id
     )
     SELECT DISTINCT meeting_id AS id
       FROM (
         SELECT meeting_id FROM recorded
         UNION
         SELECT meeting_id FROM updated_meetings
       ) touched
      ORDER BY id`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      pkDocIds,
      pkKeyTypes,
      pkKeyValues,
      qpDocIds,
      qpNames,
      qpValues,
      fpDocIds,
      fpPrefixes,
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
