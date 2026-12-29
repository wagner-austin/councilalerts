\set ON_ERROR_STOP on
SET row_security = off;

CREATE OR REPLACE VIEW :"schema".archive_count_now (table_name, city, n) AS
SELECT 'documents'::text AS table_name,
       split_part(d.category, '.', 1) AS city,
       count(*)::bigint AS n
FROM :"schema".documents d
GROUP BY 2
UNION ALL
SELECT 'document_pages'::text,
       split_part(d.category, '.', 1),
       count(*)::bigint
FROM :"schema".document_pages p
JOIN :"schema".documents d ON d.id = p.document_id
GROUP BY 2
UNION ALL
SELECT 'document_category_links'::text,
       split_part(d.category, '.', 1),
       count(*)::bigint
FROM :"schema".document_category_links l
JOIN :"schema".documents d ON d.id = l.document_id
GROUP BY 2
UNION ALL
SELECT 'document_minutes_checks'::text,
       split_part(d.category, '.', 1),
       count(*)::bigint
FROM :"schema".document_minutes_checks mc
JOIN :"schema".documents d ON d.id = mc.document_id
GROUP BY 2
UNION ALL
SELECT 'document_tombstones'::text,
       split_part(d.category, '.', 1),
       count(*)::bigint
FROM :"schema".document_tombstones t
JOIN :"schema".documents d ON d.id = t.canonical_id
GROUP BY 2
UNION ALL
SELECT 'document_categories'::text,
       c.jurisdiction,
       count(*)::bigint
FROM :"schema".document_categories c
GROUP BY 2
UNION ALL
SELECT 'mtg_bodies'::text,
       b.jurisdiction,
       count(*)::bigint
FROM :"schema".mtg_bodies b
GROUP BY 2
UNION ALL
SELECT 'mtg_meetings'::text,
       b.jurisdiction,
       count(*)::bigint
FROM :"schema".mtg_meetings m
JOIN :"schema".mtg_bodies b ON b.id = m.body_id
GROUP BY 2
UNION ALL
SELECT 'mtg_meeting_agenda_docs'::text,
       b.jurisdiction,
       count(*)::bigint
FROM :"schema".mtg_meeting_agenda_docs mad
JOIN :"schema".mtg_meetings m ON m.id = mad.meeting_id
JOIN :"schema".mtg_bodies b ON b.id = m.body_id
GROUP BY 2
UNION ALL
SELECT 'mtg_scheduled_links'::text,
       b.jurisdiction,
       count(*)::bigint
FROM :"schema".mtg_scheduled_links sl
JOIN :"schema".mtg_meetings m ON m.id = sl.meeting_id
JOIN :"schema".mtg_bodies b ON b.id = m.body_id
GROUP BY 2
UNION ALL
SELECT 'mtg_agenda_items'::text,
       b.jurisdiction,
       count(*)::bigint
FROM :"schema".mtg_agenda_items ai
JOIN :"schema".mtg_meetings m ON m.id = ai.meeting_id
JOIN :"schema".mtg_bodies b ON b.id = m.body_id
GROUP BY 2
UNION ALL
SELECT 'mtg_attachments'::text,
       b.jurisdiction,
       count(*)::bigint
FROM :"schema".mtg_attachments a
JOIN :"schema".mtg_agenda_items ai ON ai.id = a.agenda_item_id
JOIN :"schema".mtg_meetings m ON m.id = ai.meeting_id
JOIN :"schema".mtg_bodies b ON b.id = m.body_id
GROUP BY 2;

