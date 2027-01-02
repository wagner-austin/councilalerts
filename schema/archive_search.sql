\set ON_ERROR_STOP on

-- Archive database search helper functions .
-- Single-tenant, read-only public archive: tenant arguments, SECURITY DEFINER,
-- row_security settings, and tenant_visibility checks are removed. Every table
-- referenced belongs to the thirteen archive tables in ARCHIVE_TABLES.

-- Helper called by _compute_deep_link_seconds to parse [MM:SS] or [HH:MM:SS].
CREATE OR REPLACE FUNCTION public._ts_to_seconds(p_ts text) RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  parts TEXT[];
BEGIN
  IF p_ts IS NULL OR p_ts = '' THEN
    RETURN NULL;
  END IF;
  parts := string_to_array(p_ts, ':');
  IF array_length(parts, 1) = 3 THEN
    RETURN parts[1]::int * 3600 + parts[2]::int * 60 + parts[3]::int;
  ELSIF array_length(parts, 1) = 2 THEN
    RETURN parts[1]::int * 60 + parts[2]::int;
  END IF;
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public._ts_to_seconds(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._ts_to_seconds(text) TO archive_reader;

CREATE OR REPLACE FUNCTION public._compute_deep_link_seconds(p_content text, p_snippet text) RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  snippet_first_marker TEXT;
  marker_strings TEXT[];
  snippet_first_idx INT;
  plain_snippet TEXT;
  snippet_pos INT;
  match_pos INT;
  start_idx INT;
  segment_start_marker TEXT;
  segment_end_marker TEXT;
  segment_start_pos INT;
  segment_end_pos INT;
  segment_text TEXT;
  segment_text_length INT;
  matched_word TEXT;
  word_pos_in_segment INT;
  segment_start_sec INT;
  segment_end_sec INT;
BEGIN
  SELECT array_agg(m[1] ORDER BY ord) INTO marker_strings
  FROM regexp_matches(p_content, '\[(\d{1,2}:\d{2}(?::\d{2})?)\]', 'g') WITH ORDINALITY t(m, ord);
  IF marker_strings IS NULL THEN
    RETURN NULL;
  END IF;

  snippet_first_marker := substring(p_snippet from '\[(\d{1,2}:\d{2}(?::\d{2})?)\]');
  IF snippet_first_marker IS NOT NULL THEN
    snippet_first_idx := array_position(marker_strings, snippet_first_marker);
    IF snippet_first_idx IS NULL OR snippet_first_idx <= 1 THEN
      RETURN public._ts_to_seconds(marker_strings[1]);
    END IF;
    segment_start_marker := marker_strings[snippet_first_idx - 1];
    segment_end_marker := snippet_first_marker;
  ELSE
    plain_snippet := replace(replace(p_snippet, '<<', ''), '>>', '');
    snippet_pos := CASE WHEN plain_snippet <> '' THEN position(plain_snippet in p_content) ELSE 0 END;
    IF snippet_pos = 0 THEN
      RETURN public._ts_to_seconds(marker_strings[1]);
    END IF;

    matched_word := substring(p_snippet from '<<(.+?)>>');
    IF matched_word IS NOT NULL AND matched_word <> '' AND position(matched_word in plain_snippet) > 0 THEN
      match_pos := snippet_pos + position(matched_word in plain_snippet) - 1;
    ELSE
      match_pos := snippet_pos;
    END IF;

    SELECT m[1] INTO segment_start_marker
    FROM regexp_matches(substring(p_content from 1 for match_pos), '\[(\d{1,2}:\d{2}(?::\d{2})?)\]', 'g') WITH ORDINALITY t(m, ord)
    ORDER BY ord DESC
    LIMIT 1;
    IF segment_start_marker IS NULL THEN
      RETURN public._ts_to_seconds(marker_strings[1]);
    END IF;

    start_idx := array_position(marker_strings, segment_start_marker);
    IF start_idx IS NULL OR start_idx >= array_length(marker_strings, 1) THEN
      RETURN public._ts_to_seconds(segment_start_marker);
    END IF;
    segment_end_marker := marker_strings[start_idx + 1];
  END IF;

  segment_start_sec := public._ts_to_seconds(segment_start_marker);
  segment_end_sec := public._ts_to_seconds(segment_end_marker);
  IF segment_start_sec IS NULL OR segment_end_sec IS NULL
     OR segment_end_sec <= segment_start_sec THEN
    RETURN segment_start_sec;
  END IF;

  segment_start_pos := position('[' || segment_start_marker || ']' in p_content);
  segment_end_pos := position('[' || segment_end_marker || ']' in p_content);
  IF segment_start_pos = 0 OR segment_end_pos = 0
     OR segment_end_pos <= segment_start_pos THEN
    RETURN segment_start_sec;
  END IF;
  segment_text := substring(p_content from segment_start_pos for (segment_end_pos - segment_start_pos));
  segment_text_length := length(segment_text);
  IF segment_text_length <= 0 THEN
    RETURN segment_start_sec;
  END IF;

  IF match_pos IS NOT NULL THEN
    word_pos_in_segment := match_pos - segment_start_pos + 1;
    IF word_pos_in_segment <= 0 OR word_pos_in_segment > segment_text_length THEN
      RETURN segment_start_sec;
    END IF;
  ELSE
    matched_word := substring(p_snippet from '<<(.+?)>>');
    IF matched_word IS NULL OR matched_word = '' THEN
      RETURN segment_start_sec;
    END IF;
    word_pos_in_segment := position(matched_word in segment_text);
    IF word_pos_in_segment = 0 THEN
      RETURN segment_start_sec;
    END IF;
  END IF;

  RETURN segment_start_sec +
    ((word_pos_in_segment::float / segment_text_length::float)
     * (segment_end_sec - segment_start_sec))::int;
END;
$function$;

REVOKE ALL ON FUNCTION public._compute_deep_link_seconds(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._compute_deep_link_seconds(text, text) TO archive_reader;

CREATE OR REPLACE FUNCTION public.public_search_words_all_dropped(p_tsquery text) RETURNS boolean
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
  SELECT numnode(to_tsquery('english', p_tsquery)) = 0
$function$;

REVOKE ALL ON FUNCTION public.public_search_words_all_dropped(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_search_words_all_dropped(text) TO archive_reader;

CREATE OR REPLACE FUNCTION public.document_resolve_id(p_id uuid) RETURNS uuid
LANGUAGE plpgsql
STABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  v_current uuid := p_id;
  v_next    uuid;
  v_hops    integer := 0;
BEGIN
  PERFORM 1 FROM public.documents WHERE id = v_current;
  IF FOUND THEN
    RETURN v_current;
  END IF;

  LOOP
    SELECT canonical_id INTO v_next
      FROM public.document_tombstones
     WHERE id = v_current;

    IF v_next IS NULL THEN
      RETURN NULL;
    END IF;

    v_hops := v_hops + 1;
    IF v_hops > 16 THEN
      RETURN NULL;
    END IF;

    PERFORM 1 FROM public.documents WHERE id = v_next;
    IF FOUND THEN
      RETURN v_next;
    END IF;

    v_current := v_next;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.document_resolve_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.document_resolve_id(uuid) TO archive_reader;

-- Kept without proconfig and schema-qualified so PostgreSQL inlines it.
CREATE OR REPLACE FUNCTION public.document_verified_minutes_checks(
  p_document_ids uuid[] DEFAULT NULL
) RETURNS TABLE(
  document_id uuid,
  document_category text,
  document_meeting_date date,
  verified_meeting_date date
)
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $function$
  SELECT d.id, d.category, d.meeting_date, c.meeting_date
    FROM public.documents d
    JOIN public.document_minutes_checks c
      ON c.document_id = d.id
     AND c.content_revision = d.content_revision
     AND c.content_hash = d.content_hash
     AND c.page_count = d.page_count
     AND c.rule_version = d.minutes_rule_version
   WHERE c.reason = 'verified'
     AND d.minutes_rule_version > 0
     AND (p_document_ids IS NULL OR (d.id = ANY(p_document_ids) AND c.document_id = ANY(p_document_ids)));
$function$;

REVOKE ALL ON FUNCTION public.document_verified_minutes_checks(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.document_verified_minutes_checks(uuid[]) TO archive_reader;

-- (supersedes 1181_public_search_parallel_and_servable_scan.sql:63-70)
CREATE OR REPLACE FUNCTION public.document_minutes_label_verified(
  p_document_id uuid,
  p_label text
) RETURNS boolean
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_label NOT LIKE '%.minutes' THEN true ELSE EXISTS (
    SELECT 1
      FROM public.document_verified_minutes_checks(ARRAY[p_document_id]) vm
     WHERE vm.document_id = p_document_id
       AND (vm.document_category <> p_label OR vm.verified_meeting_date = vm.document_meeting_date)
  ) END
$function$;

REVOKE ALL ON FUNCTION public.document_minutes_label_verified(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.document_minutes_label_verified(uuid, text) TO archive_reader;

CREATE OR REPLACE FUNCTION public.public_search_matching_documents(
  p_meeting_date date,
  p_category_pattern text,
  p_jurisdictions text[],
  p_body_pattern text,
  p_allowed_categories text[],
  p_floor_date date
) RETURNS TABLE(document_id uuid, meeting_date date, jurisdictions text[])
LANGUAGE plpgsql
STABLE
PARALLEL RESTRICTED
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
SET jit TO 'off'
SET enable_seqscan TO 'on'
AS $function$
DECLARE
  v_allowed_distinct    TEXT[];
  v_matching_categories TEXT[];
BEGIN
  IF p_allowed_categories IS NULL OR cardinality(p_allowed_categories) = 0 THEN
    RETURN;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT cat), ARRAY[]::text[])
    INTO v_allowed_distinct
    FROM unnest(p_allowed_categories) cat;

  SELECT COALESCE(array_agg(cat), ARRAY[]::text[])
    INTO v_matching_categories
    FROM unnest(v_allowed_distinct) cat
   WHERE (p_category_pattern IS NULL OR cat LIKE p_category_pattern)
     AND (p_jurisdictions IS NULL OR split_part(cat, '.', 1) = ANY(p_jurisdictions))
     AND (p_body_pattern IS NULL OR cat LIKE p_body_pattern);

  IF cardinality(v_matching_categories) = 0 THEN
    RETURN;
  END IF;

  IF cardinality(v_matching_categories) = cardinality(v_allowed_distinct) THEN
    RETURN QUERY EXECUTE $query$
      WITH verified_checks AS MATERIALIZED (
        SELECT vm.document_id,
               bool_or(vm.verified_meeting_date = vm.document_meeting_date) AS label_verified,
               max(vm.verified_meeting_date) FILTER (
                 WHERE vm.verified_meeting_date >= $2 AND ($1 IS NULL OR vm.verified_meeting_date = $1)
               ) AS max_date
          FROM public.document_verified_minutes_checks(NULL) vm
         WHERE vm.document_category = ANY($3)
         GROUP BY vm.document_id
      ),
      servable_primary AS MATERIALIZED (
        SELECT d.id AS document_id, d.category, d.meeting_date,
               split_part(d.category, '.', 1) AS primary_jur,
               CASE
                 WHEN d.category LIKE '%.minutes' THEN vc.max_date
                 WHEN d.meeting_date >= $2 AND ($1 IS NULL OR d.meeting_date = $1) THEN d.meeting_date
                 ELSE NULL
               END AS primary_date
          FROM public.documents d
          LEFT JOIN verified_checks vc ON vc.document_id = d.id
         WHERE d.category = ANY($3)
           AND (d.category NOT LIKE '%.minutes' OR COALESCE(vc.label_verified, false))
      ),
      linked_agg AS (
        SELECT l.document_id,
               max(CASE WHEN l.category NOT LIKE '%.minutes' THEN sp.meeting_date ELSE vc.max_date END) AS link_date,
               array_agg(DISTINCT split_part(l.category, '.', 1) ORDER BY split_part(l.category, '.', 1)) AS link_jurs
          FROM public.document_category_links l
          JOIN servable_primary sp ON sp.document_id = l.document_id
          LEFT JOIN verified_checks vc ON l.category LIKE '%.minutes' AND vc.document_id = l.document_id
         WHERE l.category = ANY($3)
           AND (l.category LIKE '%.minutes' OR sp.category LIKE '%.minutes' OR split_part(l.category, '.', 1) <> sp.primary_jur)
           AND (CASE WHEN l.category NOT LIKE '%.minutes' THEN sp.meeting_date ELSE vc.max_date END) >= $2
           AND ($1 IS NULL OR (CASE WHEN l.category NOT LIKE '%.minutes' THEN sp.meeting_date ELSE vc.max_date END) = $1)
         GROUP BY l.document_id
      )
      SELECT sp.document_id,
             GREATEST(sp.primary_date, la.link_date) AS meeting_date,
             CASE
               WHEN la.link_jurs IS NULL THEN ARRAY[sp.primary_jur]
               WHEN sp.primary_date IS NULL THEN la.link_jurs
               WHEN sp.primary_jur = ANY(la.link_jurs) THEN la.link_jurs
               ELSE array_append(la.link_jurs, sp.primary_jur)
             END AS jurisdictions
        FROM servable_primary sp
        LEFT JOIN linked_agg la ON la.document_id = sp.document_id
       WHERE sp.primary_date IS NOT NULL OR la.link_date IS NOT NULL
    $query$
    USING p_meeting_date, p_floor_date, v_allowed_distinct;
    RETURN;
  END IF;

  RETURN QUERY EXECUTE $query$
    WITH allowed_docs AS MATERIALIZED (
      SELECT d.id AS document_id, d.category, d.meeting_date
        FROM public.documents d
       WHERE d.category = ANY($3)
    ),
    primary_raw AS MATERIALIZED (
      SELECT ad.document_id, ad.category, ad.meeting_date,
             split_part(ad.category, '.', 1) AS primary_jur
        FROM allowed_docs ad
       WHERE ad.category = ANY($4)
    ),
    link_raw AS MATERIALIZED (
      SELECT ad.document_id, ad.category AS doc_category, ad.meeting_date AS doc_date,
             l.category AS link_category, split_part(l.category, '.', 1) AS link_jur
        FROM public.document_category_links l
        JOIN allowed_docs ad ON ad.document_id = l.document_id
       WHERE l.category = ANY($4)
    ),
    minutes_candidates AS MATERIALIZED (
      SELECT pr.document_id FROM primary_raw pr WHERE pr.category LIKE '%.minutes'
      UNION
      SELECT lr.document_id FROM link_raw lr
       WHERE lr.doc_category LIKE '%.minutes' OR lr.link_category LIKE '%.minutes'
    ),
    verified_checks AS MATERIALIZED (
      SELECT vm.document_id,
             bool_or(vm.verified_meeting_date = vm.document_meeting_date) AS label_verified,
             max(vm.verified_meeting_date) FILTER (
               WHERE vm.verified_meeting_date >= $2 AND ($1 IS NULL OR vm.verified_meeting_date = $1)
             ) AS max_date
        FROM minutes_candidates mc
        JOIN public.document_verified_minutes_checks(NULL) vm
          ON vm.document_id = mc.document_id
       GROUP BY vm.document_id
    ),
    primary_docs AS MATERIALIZED (
      SELECT pr.document_id, pr.primary_jur,
             CASE
               WHEN pr.category LIKE '%.minutes' THEN vc.max_date
               WHEN pr.meeting_date >= $2 AND ($1 IS NULL OR pr.meeting_date = $1) THEN pr.meeting_date
               ELSE NULL
             END AS primary_date
        FROM primary_raw pr
        LEFT JOIN verified_checks vc ON vc.document_id = pr.document_id
       WHERE pr.category NOT LIKE '%.minutes' OR COALESCE(vc.label_verified, false)
    ),
    linked_agg AS MATERIALIZED (
      SELECT lr.document_id,
             max(CASE WHEN lr.link_category NOT LIKE '%.minutes' THEN lr.doc_date ELSE vc.max_date END) AS link_date,
             array_agg(DISTINCT lr.link_jur ORDER BY lr.link_jur) AS link_jurs
        FROM link_raw lr
        LEFT JOIN verified_checks vc ON vc.document_id = lr.document_id
       WHERE (lr.doc_category NOT LIKE '%.minutes' OR COALESCE(vc.label_verified, false))
         AND (CASE WHEN lr.link_category NOT LIKE '%.minutes' THEN lr.doc_date ELSE vc.max_date END) >= $2
         AND ($1 IS NULL OR (CASE WHEN lr.link_category NOT LIKE '%.minutes' THEN lr.doc_date ELSE vc.max_date END) = $1)
       GROUP BY lr.document_id
    )
    SELECT pd.document_id,
           GREATEST(pd.primary_date, la.link_date) AS meeting_date,
           CASE
             WHEN la.link_jurs IS NULL THEN ARRAY[pd.primary_jur]
             WHEN pd.primary_date IS NULL THEN la.link_jurs
             WHEN pd.primary_jur = ANY(la.link_jurs) THEN la.link_jurs
             ELSE array_append(la.link_jurs, pd.primary_jur)
           END AS jurisdictions
      FROM primary_docs pd
      LEFT JOIN linked_agg la ON la.document_id = pd.document_id
     WHERE pd.primary_date IS NOT NULL OR la.link_date IS NOT NULL
    UNION ALL
    SELECT la.document_id, la.link_date AS meeting_date, la.link_jurs AS jurisdictions
      FROM linked_agg la
     WHERE NOT EXISTS (SELECT 1 FROM primary_docs pd WHERE pd.document_id = la.document_id)
  $query$
  USING p_meeting_date, p_floor_date, v_allowed_distinct, v_matching_categories;
END;
$function$;

REVOKE ALL ON FUNCTION public.public_search_matching_documents(date, text, text[], text, text[], date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_search_matching_documents(date, text, text[], text, text[], date) TO archive_reader;

CREATE OR REPLACE FUNCTION public.document_meeting_link_rows(
  p_document_id uuid,
  p_body_labels text[] DEFAULT NULL,
  p_floor_date date DEFAULT NULL
) RETURNS TABLE(
  meeting_id integer,
  meeting_date date,
  meeting_type text,
  meeting_name text,
  jurisdiction text,
  body text,
  role text,
  role_order integer,
  item_id integer,
  item_number text,
  item_title text,
  item_position integer,
  agenda_url text,
  video_url text
)
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
  SELECT m.id, m.date, m.meeting_type, m.name, b.jurisdiction, b.slug,
         link.role, link.role_order,
         item.id, NULLIF(item.number, ''), item.title, item.position,
         NULLIF(m.agenda_url, ''), NULLIF(m.video_url, '')
  FROM (
    SELECT meeting.id AS meeting_id, 'agenda' AS role, 1 AS role_order, NULL::int AS item_id
      FROM public.mtg_meetings meeting
     WHERE meeting.agenda_doc_id = p_document_id
    UNION
    SELECT mad.meeting_id, 'agenda', 1, NULL::int
      FROM public.mtg_meeting_agenda_docs mad
     WHERE mad.document_id = p_document_id
    UNION
    SELECT meeting.id, 'agenda', 1, NULL::int
      FROM public.documents doc
      JOIN public.mtg_meetings meeting
        ON meeting.agenda_url = doc.source
       AND meeting.agenda_url IS NOT NULL
       AND meeting.agenda_url <> ''
      JOIN public.mtg_bodies owner ON owner.id = meeting.body_id
     WHERE doc.id = p_document_id
       AND doc.source <> ''
       AND doc.category LIKE '%.agenda'
    UNION
    SELECT meeting.id, 'minutes', 2, NULL::int
      FROM public.mtg_meetings meeting
     WHERE meeting.minutes_vault_id = p_document_id
    UNION
    SELECT meeting.id, 'transcript', 3, NULL::int
      FROM public.mtg_meetings meeting
     WHERE meeting.transcript_vault_id = p_document_id
    UNION
    SELECT filed.meeting_id, 'attachment', 4, filed.id
      FROM public.mtg_attachments attachment
      JOIN public.mtg_agenda_items filed ON filed.id = attachment.agenda_item_id
     WHERE attachment.vault_doc_id = p_document_id
  ) link
  JOIN public.mtg_meetings m ON m.id = link.meeting_id
  JOIN public.mtg_bodies b ON b.id = m.body_id
  LEFT JOIN public.mtg_agenda_items item ON item.id = link.item_id
  WHERE (p_body_labels IS NULL OR b.jurisdiction || '.' || b.slug = ANY(p_body_labels))
    AND (p_floor_date IS NULL OR m.date >= p_floor_date)
    AND m.agenda_status <> 'scheduled';
$function$;

REVOKE ALL ON FUNCTION public.document_meeting_link_rows(uuid, text[], date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.document_meeting_link_rows(uuid, text[], date) TO archive_reader;

CREATE OR REPLACE FUNCTION public.document_meeting_links(
  p_document_id uuid,
  p_body_labels text[] DEFAULT NULL,
  p_floor_date date DEFAULT NULL
) RETURNS jsonb
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'meetingId', link.meeting_id,
        'date', to_char(link.meeting_date, 'YYYY-MM-DD'),
        'meetingType', link.meeting_type,
        'meetingName', link.meeting_name,
        'jurisdiction', link.jurisdiction,
        'body', link.body,
        'role', link.role,
        'agendaItem', CASE
          WHEN link.item_id IS NULL THEN NULL
          ELSE jsonb_build_object(
            'id', link.item_id,
            'number', link.item_number,
            'title', link.item_title)
        END,
        'agendaUrl', link.agenda_url,
        'videoUrl', link.video_url)
      ORDER BY link.meeting_date, link.meeting_id, link.role_order, link.item_position, link.item_id),
    '[]'::jsonb)
  FROM public.document_meeting_link_rows(p_document_id, p_body_labels, p_floor_date) link;
$function$;

REVOKE ALL ON FUNCTION public.document_meeting_links(uuid, text[], date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.document_meeting_links(uuid, text[], date) TO archive_reader;

CREATE OR REPLACE FUNCTION public.document_home_meeting(
  p_document_id uuid,
  p_document_date date DEFAULT NULL,
  p_body_labels text[] DEFAULT NULL,
  p_floor_date date DEFAULT NULL
) RETURNS integer
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
  SELECT link.meeting_id
    FROM public.document_meeting_link_rows(p_document_id, p_body_labels, p_floor_date) link
   ORDER BY link.role = 'attachment',
            link.meeting_date IS DISTINCT FROM p_document_date,
            link.meeting_date, link.meeting_id, link.role_order, link.item_position, link.item_id
   LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.document_home_meeting(uuid, date, text[], date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.document_home_meeting(uuid, date, text[], date) TO archive_reader;

-- Set-based batch form of document_home_meeting for archive_search.
CREATE OR REPLACE FUNCTION public.document_home_meetings(
  p_document_ids uuid[],
  p_document_dates date[],
  p_body_labels text[] DEFAULT NULL,
  p_floor_date date DEFAULT NULL
) RETURNS TABLE(document_id uuid, home_meeting_id integer)
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $function$
  WITH inp AS MATERIALIZED (
    SELECT DISTINCT u.document_id, u.meeting_date
      FROM unnest(p_document_ids, p_document_dates) AS u(document_id, meeting_date)
     WHERE u.document_id IS NOT NULL
  ),
  doc_ids AS MATERIALIZED (
    SELECT COALESCE(array_agg(i.document_id), ARRAY[]::uuid[]) AS ids
      FROM inp i
  ),
  raw_links AS (
    SELECT m.agenda_doc_id AS document_id, m.id AS meeting_id,
           'agenda'::text AS role, 1 AS role_order, NULL::int AS item_id
      FROM public.mtg_meetings m, doc_ids di
     WHERE m.agenda_doc_id = ANY(di.ids)
    UNION
    SELECT mad.document_id, mad.meeting_id, 'agenda'::text, 1, NULL::int
      FROM public.mtg_meeting_agenda_docs mad, doc_ids di
     WHERE mad.document_id = ANY(di.ids)
    UNION
    SELECT doc.id, m.id, 'agenda'::text, 1, NULL::int
      FROM public.documents doc
      JOIN doc_ids di ON doc.id = ANY(di.ids)
      JOIN public.mtg_meetings m
        ON m.agenda_url = doc.source
       AND m.agenda_url IS NOT NULL
       AND m.agenda_url <> ''
      JOIN public.mtg_bodies owner ON owner.id = m.body_id
     WHERE doc.source <> ''
       AND doc.category LIKE '%.agenda'
    UNION
    SELECT m.minutes_vault_id, m.id, 'minutes'::text, 2, NULL::int
      FROM public.mtg_meetings m, doc_ids di
     WHERE m.minutes_vault_id = ANY(di.ids)
    UNION
    SELECT m.transcript_vault_id, m.id, 'transcript'::text, 3, NULL::int
      FROM public.mtg_meetings m, doc_ids di
     WHERE m.transcript_vault_id = ANY(di.ids)
    UNION
    SELECT att.vault_doc_id, filed.meeting_id, 'attachment'::text, 4, filed.id
      FROM public.mtg_attachments att
      JOIN doc_ids di ON att.vault_doc_id = ANY(di.ids)
      JOIN public.mtg_agenda_items filed ON filed.id = att.agenda_item_id
  )
  SELECT DISTINCT ON (rl.document_id)
         rl.document_id,
         m.id AS home_meeting_id
    FROM raw_links rl
    JOIN inp ON inp.document_id = rl.document_id
    JOIN public.mtg_meetings m ON m.id = rl.meeting_id
    JOIN public.mtg_bodies b ON b.id = m.body_id
    LEFT JOIN public.mtg_agenda_items item ON item.id = rl.item_id
   WHERE (p_body_labels IS NULL OR b.jurisdiction || '.' || b.slug = ANY(p_body_labels))
     AND (p_floor_date IS NULL OR m.date >= p_floor_date)
     AND m.agenda_status <> 'scheduled'
   ORDER BY rl.document_id,
            rl.role = 'attachment',
            m.date IS DISTINCT FROM inp.meeting_date,
            m.date, m.id, rl.role_order, item.position, item.id;
$function$;

REVOKE ALL ON FUNCTION public.document_home_meetings(uuid[], date[], text[], date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.document_home_meetings(uuid[], date[], text[], date) TO archive_reader;

CREATE OR REPLACE FUNCTION public.public_search_select_doc_pages(
  p_tsquery tsquery,
  p_doc_ids uuid[],
  p_take_limits integer[],
  p_match_counts integer[],
  p_page_counts integer[]
) RETURNS TABLE(document_id uuid, page_id uuid, page_number integer)
LANGUAGE plpgsql
STABLE
PARALLEL RESTRICTED
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
SET jit TO 'off'
AS $function$
DECLARE
  c_density_divisor  CONSTANT INT := 4;
  c_small_doc_factor CONSTANT INT := 2;
  c_min_bitmap_waste CONSTANT BIGINT := 1000;
  v_high_ids         UUID[];
  v_high_limits      INTEGER[];
  v_low_ids          UUID[];
  v_low_limits       INTEGER[];
  v_low_waste        BIGINT;
BEGIN
  IF p_tsquery IS NULL OR p_doc_ids IS NULL OR cardinality(p_doc_ids) = 0 THEN
    RETURN;
  END IF;

  WITH specs AS (
    SELECT u.doc_id,
           max(GREATEST(COALESCE(u.take_limit, 0), 0))::integer AS take_limit,
           max(GREATEST(COALESCE(u.match_count, 0), 0))::integer AS match_count,
           max(GREATEST(COALESCE(u.page_count, 0), 0))::integer AS page_count
      FROM unnest(p_doc_ids, p_take_limits, p_match_counts, p_page_counts)
           AS u(doc_id, take_limit, match_count, page_count)
     WHERE u.doc_id IS NOT NULL
       AND COALESCE(u.take_limit, 0) > 0
     GROUP BY u.doc_id
  ),
  partitioned AS (
    SELECT s.doc_id,
           s.take_limit,
           (s.page_count > LEAST(s.take_limit, GREATEST(s.match_count, 1)) * c_small_doc_factor
            AND s.match_count * c_density_divisor < s.page_count) AS is_low_density,
           GREATEST(
             LEAST(
               s.page_count::bigint,
               (LEAST(s.take_limit, GREATEST(s.match_count, 1))::bigint * s.page_count::bigint)
                 / GREATEST(s.match_count, 1)
             ) - LEAST(s.take_limit, GREATEST(s.match_count, 1))::bigint,
             0
           ) AS est_waste
      FROM specs s
  )
  SELECT COALESCE(array_agg(p.doc_id ORDER BY p.doc_id) FILTER (WHERE NOT p.is_low_density), ARRAY[]::uuid[]),
         COALESCE(array_agg(p.take_limit ORDER BY p.doc_id) FILTER (WHERE NOT p.is_low_density), ARRAY[]::integer[]),
         COALESCE(array_agg(p.doc_id ORDER BY p.doc_id) FILTER (WHERE p.is_low_density), ARRAY[]::uuid[]),
         COALESCE(array_agg(p.take_limit ORDER BY p.doc_id) FILTER (WHERE p.is_low_density), ARRAY[]::integer[]),
         COALESCE(sum(p.est_waste) FILTER (WHERE p.is_low_density), 0)
    INTO v_high_ids, v_high_limits, v_low_ids, v_low_limits, v_low_waste
    FROM partitioned p;

  IF cardinality(v_low_ids) > 0 AND v_low_waste < c_min_bitmap_waste THEN
    v_high_ids := v_high_ids || v_low_ids;
    v_high_limits := v_high_limits || v_low_limits;
    v_low_ids := ARRAY[]::uuid[];
    v_low_limits := ARRAY[]::integer[];
  END IF;

  IF cardinality(v_high_ids) > 0 THEN
    RETURN QUERY
    SELECT d.document_id, candidate.page_id, candidate.page_number
      FROM unnest(v_high_ids, v_high_limits) AS d(document_id, take_limit)
      CROSS JOIN LATERAL (
        SELECT dp.id AS page_id, dp.page_number
          FROM public.document_pages dp
         WHERE dp.document_id = d.document_id
           AND dp.content_tsv @@ p_tsquery
         ORDER BY dp.page_number
         LIMIT d.take_limit
      ) candidate;
  END IF;

  IF cardinality(v_low_ids) > 0 THEN
    RETURN QUERY EXECUTE $q$
      WITH limits AS (
        SELECT u.document_id, u.take_limit
          FROM unnest($2::uuid[], $3::integer[]) AS u(document_id, take_limit)
      ),
      matched AS (
        SELECT dp.document_id, dp.id AS page_id, dp.page_number,
               row_number() OVER (PARTITION BY dp.document_id ORDER BY dp.page_number) AS rn
          FROM public.document_pages dp
         WHERE dp.content_tsv @@ $1
           AND dp.document_id = ANY($2)
      )
      SELECT m.document_id, m.page_id, m.page_number
        FROM matched m
        JOIN limits l ON l.document_id = m.document_id
       WHERE m.rn <= l.take_limit
    $q$
    USING p_tsquery, v_low_ids, v_low_limits;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.public_search_select_doc_pages(tsquery, uuid[], integer[], integer[], integer[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_search_select_doc_pages(tsquery, uuid[], integer[], integer[], integer[]) TO archive_reader;

CREATE OR REPLACE FUNCTION public.public_search_page_groups(
  p_tsquery tsquery,
  p_documents uuid[],
  p_pages integer[],
  p_scores real[],
  p_dates date[],
  p_match_counts integer[],
  p_offset integer,
  p_limit integer,
  p_matches_per_group integer,
  p_pages_per_match integer,
  p_body_labels text[],
  p_floor_date date
) RETURNS TABLE(
  title text,
  document_id uuid,
  page_number integer,
  snippet text,
  rank real,
  total_count bigint,
  category text,
  source text,
  first_page_timestamp text,
  deep_link_seconds integer,
  meeting_date date,
  meeting_links jsonb,
  home_meeting_id integer,
  group_match_count bigint,
  total_groups bigint,
  matching_pages integer[],
  matching_page_count integer
)
LANGUAGE sql
STABLE
PARALLEL RESTRICTED
AS $function$
  WITH inp AS MATERIALIZED (
    SELECT c.document_id, c.page_number, c.score, c.meeting_date, c.match_count, c.ordinal
      FROM unnest(p_documents, p_pages, p_scores, p_dates, p_match_counts)
           WITH ORDINALITY c(document_id, page_number, score, meeting_date, match_count, ordinal)
  ),
  home_mtgs AS MATERIALIZED (
    SELECT hm.document_id, hm.home_meeting_id
      FROM public.document_home_meetings(p_documents, p_dates, p_body_labels, p_floor_date) hm
  ),
  candidate AS MATERIALIZED (
    SELECT i.document_id, i.page_number, i.score, i.meeting_date, i.match_count, i.ordinal,
           hm.home_meeting_id
      FROM inp i
      LEFT JOIN home_mtgs hm ON hm.document_id = i.document_id
  ),
  grouped AS MATERIALIZED (
    SELECT c.document_id, c.page_number, c.score, c.meeting_date, c.match_count, c.ordinal, c.home_meeting_id,
           min(c.ordinal) OVER meeting_group AS group_ordinal,
           row_number() OVER (meeting_group ORDER BY c.ordinal) AS match_rank,
           count(*) OVER meeting_group AS group_match_count
      FROM candidate c
    WINDOW meeting_group AS (
      PARTITION BY c.home_meeting_id,
                   CASE WHEN c.home_meeting_id IS NULL THEN c.document_id END)
  ),
  counted AS (SELECT count(DISTINCT g.group_ordinal)::bigint AS total_groups FROM grouped g),
  page_groups AS (
    SELECT DISTINCT g.group_ordinal FROM grouped g ORDER BY g.group_ordinal OFFSET p_offset LIMIT p_limit
  ),
  shown AS MATERIALIZED (
    SELECT g.* FROM grouped g JOIN page_groups pg ON pg.group_ordinal = g.group_ordinal
     WHERE g.match_rank <= p_matches_per_group
  ),
  shown_match_arrays AS (
    SELECT COALESCE(array_agg(x.document_id ORDER BY x.document_id), ARRAY[]::uuid[]) AS doc_ids,
           COALESCE(array_agg(p_pages_per_match ORDER BY x.document_id), ARRAY[]::integer[]) AS take_limits,
           COALESCE(array_agg(x.match_count ORDER BY x.document_id), ARRAY[]::integer[]) AS match_counts,
           COALESCE(array_agg(x.page_count ORDER BY x.document_id), ARRAY[]::integer[]) AS page_counts
      FROM (
        SELECT s.document_id,
               max(s.match_count)::integer AS match_count,
               COALESCE(max(d.page_count), 0)::integer AS page_count
          FROM shown s
          JOIN public.documents d ON d.id = s.document_id
         WHERE p_tsquery IS NOT NULL
         GROUP BY s.document_id
      ) x
  ),
  shown_matched_pages AS MATERIALIZED (
    SELECT sp.document_id,
           array_agg(sp.page_number ORDER BY sp.page_number) AS pages
      FROM shown_match_arrays sma
      CROSS JOIN LATERAL public.public_search_select_doc_pages(
        p_tsquery, sma.doc_ids, sma.take_limits, sma.match_counts, sma.page_counts
      ) sp
     GROUP BY sp.document_id
  )
  SELECT
    d.title, s.document_id, s.page_number, hd.snippet, s.score AS rank,
    cardinality(p_documents)::bigint AS total_count, d.category, d.source,
    CASE WHEN p_tsquery IS NOT NULL AND d.category LIKE '%.transcript'
      THEN substring(dp.content from '\[(\d{1,2}:\d{2}(?::\d{2})?)\]') ELSE NULL END AS first_page_timestamp,
    CASE WHEN p_tsquery IS NOT NULL AND d.category LIKE '%.transcript'
      THEN public._compute_deep_link_seconds(dp.content, hd.snippet) ELSE NULL END AS deep_link_seconds,
    s.meeting_date,
    public.document_meeting_links(s.document_id, p_body_labels, p_floor_date) AS meeting_links,
    s.home_meeting_id, s.group_match_count, counted.total_groups,
    COALESCE(smp.pages, ARRAY[]::integer[]) AS matching_pages,
    s.match_count AS matching_page_count
  FROM shown s
  JOIN public.documents d ON d.id = s.document_id
  LEFT JOIN public.document_pages dp
    ON dp.document_id = s.document_id AND dp.page_number = s.page_number
  LEFT JOIN shown_matched_pages smp ON smp.document_id = s.document_id
  CROSS JOIN counted
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN p_tsquery IS NULL THEN COALESCE(LEFT(dp.content, 400), ''::text)
      ELSE ts_headline('english', dp.content, p_tsquery,
        'StartSel=<<, StopSel=>>, MaxWords=120, MinWords=80, ShortWord=3, MaxFragments=0')
    END AS snippet
  ) hd
  ORDER BY s.group_ordinal, s.ordinal;
$function$;

REVOKE ALL ON FUNCTION public.public_search_page_groups(tsquery, uuid[], integer[], real[], date[], integer[], integer, integer, integer, integer, text[], date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_search_page_groups(tsquery, uuid[], integer[], real[], date[], integer[], integer, integer, integer, integer, text[], date) TO archive_reader;

-- Words-only full-text search across public council documents:
--   * matching_documents and matching_jurisdictions count from documents.doc_tsv @@ p_tsquery
--     (or document_pages.content_tsv for phrase queries, since doc_tsv is positionless).
--   * Candidate selection takes the newest matching documents by meeting_date without
--     reading doc_tsv TOAST blobs; page ranking uses document_pages.content_tsv.
--   * doc_stats and matching_page_count/matching_pages compute only for returned-page
--     documents via document_pages_doc_page_unique.
--   * facet-only minutes queries drop the 1209:349-351 category priority so primary and
--     attachment minutes order by recorded sitting date DESC (matching sort='date').
BEGIN;

DROP FUNCTION IF EXISTS public.archive_search(text, integer, integer, date, text, text[], text, text[], text);

CREATE FUNCTION public.archive_search(
  p_tsquery text,
  p_limit integer,
  p_offset integer,
  p_meeting_date date,
  p_category_pattern text,
  p_jurisdictions text[],
  p_body_pattern text,
  p_allowed_categories text[],
  p_sort text
) RETURNS TABLE(
  title text,
  document_id uuid,
  page_number integer,
  snippet text,
  rank real,
  total_count bigint,
  category text,
  source text,
  first_page_timestamp text,
  deep_link_seconds integer,
  meeting_date date,
  meeting_links jsonb,
  home_meeting_id integer,
  group_match_count bigint,
  total_groups bigint,
  matching_pages integer[],
  matching_page_count integer,
  matching_documents bigint,
  matching_jurisdictions bigint,
  matching_documents_capped boolean
)
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
SET jit TO 'off'
SET max_parallel_workers_per_gather TO '4'
AS $function$
DECLARE
  c_floor_date        CONSTANT DATE := DATE '2020-01-01';
  c_dense_documents   CONSTANT INT := 300;
  c_pages_per_dense   CONSTANT INT := 3;
  c_broad_threshold   CONSTANT INT := 5000;
  c_listed_documents  CONSTANT INT := 1000;
  c_group_matches     CONSTANT INT := 3;
  c_match_pages       CONSTANT INT := 20;
  v_tsquery           tsquery;
  v_pre_tsquery       tsquery;
  v_servable          UUID[];
  v_servable_dates    DATE[];
  v_servable_jurs     TEXT[];
  v_body_labels       TEXT[];
  v_minutes_only      BOOLEAN;
  v_matched_ids       UUID[];
  v_candidate_limit   INT;
  v_pages_per_doc     INT;
  v_keyword_pages_cte TEXT;
  v_shown_stats_cte   TEXT;
BEGIN
  IF p_allowed_categories IS NULL OR cardinality(p_allowed_categories) = 0 THEN
    RAISE EXCEPTION
      'archive_search: p_allowed_categories must be a non-empty allowlist';
  END IF;
  IF p_jurisdictions IS NOT NULL AND cardinality(p_jurisdictions) = 0 THEN
    RAISE EXCEPTION
      'archive_search: p_jurisdictions must be NULL or a non-empty set of jurisdiction slugs';
  END IF;
  IF p_sort IS NULL OR p_sort NOT IN ('relevance', 'date') THEN
    RAISE EXCEPTION 'archive_search: p_sort must be ''relevance'' or ''date'', got %', p_sort;
  END IF;

  SELECT array_agg(DISTINCT split_part(allowed, '.', 1) || '.' || split_part(allowed, '.', 2))
    INTO v_body_labels
    FROM unnest(p_allowed_categories) allowed;

  IF p_tsquery IS NOT NULL AND length(p_tsquery) > 0 THEN
    v_tsquery := to_tsquery('english', p_tsquery);
    -- documents.doc_tsv is positionless, so strip phrase operators (<-> / <N>) to &
    -- for the document-level prefilter; document_pages.content_tsv enforces exact
    -- phrase adjacency and same-page co-occurrence below.
    v_pre_tsquery := regexp_replace(v_tsquery::text, '<(?:-|[0-9]+)>', '&', 'g')::tsquery;
  END IF;

  SELECT COALESCE(array_agg(selected.document_id), ARRAY[]::uuid[]),
         COALESCE(array_agg(selected.meeting_date), ARRAY[]::date[]),
         COALESCE(array_agg(array_to_string(selected.jurisdictions, ',')), ARRAY[]::text[])
    INTO v_servable, v_servable_dates, v_servable_jurs
    FROM public.public_search_matching_documents(
      p_meeting_date, p_category_pattern, p_jurisdictions,
      p_body_pattern, p_allowed_categories, c_floor_date
    ) selected;

  IF cardinality(v_servable) = 0 THEN
    RETURN;
  END IF;

  IF v_tsquery IS NULL THEN
    v_minutes_only := (p_category_pattern IS NOT NULL AND p_category_pattern LIKE '%.minutes')
      OR NOT EXISTS (
        SELECT 1 FROM unnest(p_allowed_categories) cat WHERE cat NOT LIKE '%.minutes'
      );

    RETURN QUERY EXECUTE format($query$
    WITH selected AS MATERIALIZED (
      SELECT s.document_id, s.meeting_date, s.jurs
        FROM unnest($1::uuid[], $2::date[], $3::text[]) s(document_id, meeting_date, jurs)
    ),
    base AS MATERIALIZED (
      SELECT s.document_id AS id, %s AS cat_prio, s.meeting_date, s.jurs
        FROM selected s %s
    ),
    totals AS (
      SELECT count(*)::bigint AS matching_documents,
             (SELECT count(DISTINCT city)::bigint
                FROM (SELECT DISTINCT b0.jurs FROM base b0) dj
                CROSS JOIN LATERAL unnest(string_to_array(dj.jurs, ',')) city) AS matching_jurisdictions
        FROM base
    ),
    cutoff AS (
      SELECT b.cat_prio, b.meeting_date FROM base b
       ORDER BY b.cat_prio, b.meeting_date DESC NULLS LAST OFFSET ($6 - 1) LIMIT 1
    ),
    window_rows AS MATERIALIZED (
      SELECT b.id, b.cat_prio, b.meeting_date
        FROM base b LEFT JOIN cutoff c ON true
       WHERE c.cat_prio IS NULL OR b.cat_prio < c.cat_prio
          OR (b.cat_prio = c.cat_prio AND (c.meeting_date IS NULL OR (b.meeting_date IS NOT NULL AND b.meeting_date >= c.meeting_date)))
    ),
    listed AS (
      SELECT w.id, w.meeting_date,
             row_number() OVER (ORDER BY w.cat_prio, w.meeting_date DESC NULLS LAST, d.title, w.id) AS ord
        FROM window_rows w JOIN public.documents d ON d.id = w.id
       ORDER BY w.cat_prio, w.meeting_date DESC NULLS LAST, d.title, w.id LIMIT $6
    ),
    candidates AS (
      SELECT COALESCE(array_agg(l.id ORDER BY l.ord), ARRAY[]::uuid[]) AS documents,
             COALESCE(array_agg(1 ORDER BY l.ord), ARRAY[]::integer[]) AS pages,
             COALESCE(array_agg(0.0::real ORDER BY l.ord), ARRAY[]::real[]) AS scores,
             COALESCE(array_agg(l.meeting_date ORDER BY l.ord), ARRAY[]::date[]) AS dates,
             COALESCE(array_agg(0 ORDER BY l.ord), ARRAY[]::integer[]) AS match_counts
        FROM listed l
    )
    SELECT g.title, g.document_id, g.page_number, g.snippet, g.rank, g.total_count,
           g.category, g.source, g.first_page_timestamp, g.deep_link_seconds,
           g.meeting_date, g.meeting_links, g.home_meeting_id, g.group_match_count, g.total_groups,
           g.matching_pages, g.matching_page_count, t.matching_documents, t.matching_jurisdictions,
           false AS matching_documents_capped
      FROM candidates c CROSS JOIN totals t
      CROSS JOIN LATERAL public.public_search_page_groups(
        NULL::tsquery, c.documents, c.pages, c.scores, c.dates, c.match_counts,
        $4, $5, $7, $8, $9, $10) WITH ORDINALITY g
     ORDER BY g.ordinality
    $query$,
    CASE
      WHEN p_sort = 'date' OR v_minutes_only THEN '0'
      ELSE $expr$CASE WHEN d.category LIKE '%.agenda' THEN 0 WHEN d.category LIKE '%.minutes' THEN 1
               WHEN d.category LIKE '%.transcript' THEN 2 WHEN d.category LIKE '%.staff-report' THEN 3 ELSE 9 END$expr$
    END,
    CASE
      WHEN p_sort = 'date' OR v_minutes_only THEN ''
      ELSE 'JOIN public.documents d ON d.id = s.document_id'
    END)
    USING v_servable, v_servable_dates, v_servable_jurs,
          p_offset, p_limit, c_listed_documents, c_group_matches, c_match_pages,
          v_body_labels, c_floor_date;
    RETURN;
  END IF;

  IF cardinality(v_servable) <= 500 THEN
    EXECUTE 'SELECT COALESCE(array_agg(d.id), ARRAY[]::uuid[]) FROM public.documents d WHERE d.id = ANY($1) AND d.doc_tsv @@ $2'
      INTO v_matched_ids
      USING v_servable, v_pre_tsquery;
  ELSE
    -- Dynamic EXECUTE avoids PL/pgSQL switching to a generic seq-scan plan on query #6+.
    PERFORM set_config('enable_seqscan', 'off', true);
    PERFORM set_config('work_mem', '32MB', true);
    EXECUTE 'SELECT COALESCE(array_agg(d.id), ARRAY[]::uuid[]) FROM public.documents d WHERE d.doc_tsv @@ $1'
      INTO v_matched_ids
      USING v_pre_tsquery;
    PERFORM set_config('enable_seqscan', 'on', true);
  END IF;

  IF cardinality(v_matched_ids) = 0 THEN
    RETURN;
  END IF;

  IF p_sort = 'date' THEN
    IF numnode(v_tsquery) <= 1 THEN
      RETURN QUERY EXECUTE $query$
      WITH matched_docs AS MATERIALIZED (
        SELECT s.document_id, s.meeting_date, s.jurs
          FROM unnest($2::uuid[], $5::date[], $6::text[]) s(document_id, meeting_date, jurs)
          JOIN unnest($12::uuid[]) m(document_id) ON m.document_id = s.document_id
      ),
      totals AS (
        SELECT count(*)::bigint AS matching_documents,
               (SELECT count(DISTINCT city)::bigint
                  FROM (SELECT DISTINCT md0.jurs FROM matched_docs md0) dj
                  CROSS JOIN LATERAL unnest(string_to_array(dj.jurs, ',')) city) AS matching_jurisdictions
          FROM matched_docs
      ),
      listed_raw AS MATERIALIZED (
        SELECT md0.document_id, md0.meeting_date,
               row_number() OVER (ORDER BY md0.meeting_date DESC NULLS LAST, md0.document_id) AS ordinal
          FROM matched_docs md0
         ORDER BY md0.meeting_date DESC NULLS LAST, md0.document_id
         LIMIT $9
      ),
      home_mtgs AS MATERIALIZED (
        SELECT hm.document_id, hm.home_meeting_id
          FROM (
            SELECT COALESCE(array_agg(lr.document_id), ARRAY[]::uuid[]) AS ids,
                   COALESCE(array_agg(lr.meeting_date), ARRAY[]::date[]) AS dates
              FROM listed_raw lr
          ) arr
          CROSS JOIN LATERAL public.document_home_meetings(arr.ids, arr.dates, $7, $8) hm
      ),
      listed AS MATERIALIZED (
        SELECT lr.document_id, lr.meeting_date, lr.ordinal, hm.home_meeting_id
          FROM listed_raw lr
          LEFT JOIN home_mtgs hm ON hm.document_id = lr.document_id
      ),
      grouped AS MATERIALIZED (
        SELECT l.document_id, l.meeting_date, l.ordinal, l.home_meeting_id,
               min(l.ordinal) OVER meeting_group AS group_ordinal,
               row_number() OVER (meeting_group ORDER BY l.ordinal) AS match_rank,
               count(*) OVER meeting_group AS group_match_count
          FROM listed l
        WINDOW meeting_group AS (
          PARTITION BY l.home_meeting_id,
                       CASE WHEN l.home_meeting_id IS NULL THEN l.document_id END
        )
      ),
      counted AS (
        SELECT count(*)::bigint AS total_count,
               count(DISTINCT g.group_ordinal)::bigint AS total_groups
          FROM grouped g
      ),
      page_groups AS (
        SELECT DISTINCT g.group_ordinal
          FROM grouped g
         ORDER BY g.group_ordinal
        OFFSET $3 LIMIT $4
      ),
      shown AS MATERIALIZED (
        SELECT g.*
          FROM grouped g
          JOIN page_groups pg ON pg.group_ordinal = g.group_ordinal
         WHERE g.match_rank <= $10
      ),
      shown_doc_ids AS MATERIALIZED (
        SELECT DISTINCT s.document_id FROM shown s
      ),
      shown_page_stats AS MATERIALIZED (
        SELECT sd.document_id,
               st.first_page,
               st.matching_page_count,
               st.matching_pages
          FROM shown_doc_ids sd
          CROSS JOIN LATERAL (
            SELECT min(dp.page_number) AS first_page,
                   count(*)::integer AS matching_page_count,
                   (array_agg(dp.page_number ORDER BY dp.page_number))[1:$11] AS matching_pages
              FROM public.document_pages dp
             WHERE dp.document_id = sd.document_id
               AND (dp.content_tsv || ''::tsvector) @@ $1
          ) st
      )
      SELECT
        d.title,
        s.document_id,
        COALESCE(sps.first_page, 1) AS page_number,
        hd.snippet,
        0.0::real AS rank,
        counted.total_count,
        d.category,
        d.source,
        CASE WHEN d.category LIKE '%.transcript'
          THEN substring(dp.content from '\[(\d{1,2}:\d{2}(?::\d{2})?)\]') ELSE NULL END AS first_page_timestamp,
        CASE WHEN d.category LIKE '%.transcript'
          THEN public._compute_deep_link_seconds(dp.content, hd.snippet) ELSE NULL END AS deep_link_seconds,
        s.meeting_date,
        public.document_meeting_links(s.document_id, $7, $8) AS meeting_links,
        s.home_meeting_id,
        s.group_match_count,
        counted.total_groups,
        COALESCE(sps.matching_pages, ARRAY[]::integer[]) AS matching_pages,
        COALESCE(sps.matching_page_count, 0) AS matching_page_count,
        totals.matching_documents,
        totals.matching_jurisdictions,
        false AS matching_documents_capped
      FROM shown s
      JOIN public.documents d ON d.id = s.document_id
      LEFT JOIN shown_page_stats sps ON sps.document_id = s.document_id
      LEFT JOIN public.document_pages dp
        ON dp.document_id = s.document_id
       AND dp.page_number = COALESCE(sps.first_page, 1)
      CROSS JOIN counted
      CROSS JOIN totals
      CROSS JOIN LATERAL (
        SELECT ts_headline('english', dp.content, $1,
          'StartSel=<<, StopSel=>>, MaxWords=120, MinWords=80, ShortWord=3, MaxFragments=0') AS snippet
      ) hd
      ORDER BY s.group_ordinal, s.ordinal
      $query$
      USING v_tsquery, v_servable, p_offset, p_limit, v_servable_dates, v_servable_jurs,
            v_body_labels, c_floor_date, c_listed_documents, c_group_matches, c_match_pages,
            v_matched_ids;
      RETURN;
    END IF;

    IF cardinality(v_matched_ids) < c_broad_threshold THEN
      RETURN QUERY EXECUTE $query$
      WITH matched_docs AS MATERIALIZED (
        SELECT s.document_id, s.meeting_date, s.jurs
          FROM unnest($2::uuid[], $5::date[], $6::text[]) s(document_id, meeting_date, jurs)
          JOIN unnest($12::uuid[]) m(document_id) ON m.document_id = s.document_id
      ),
      all_ids AS MATERIALIZED (
        SELECT COALESCE(array_agg(md0.document_id), ARRAY[]::uuid[]) AS ids
          FROM matched_docs md0
      ),
      page_hits AS MATERIALIZED (
        SELECT dp.document_id,
               min(dp.page_number) AS first_page,
               count(*)::integer AS matching_page_count,
               (array_agg(dp.page_number ORDER BY dp.page_number))[1:$11] AS matching_pages
          FROM all_ids ai
          JOIN public.document_pages dp
            ON dp.document_id = ANY(ai.ids)
           AND dp.content_tsv @@ $1
         GROUP BY dp.document_id
      ),
      verified_all AS MATERIALIZED (
        SELECT md0.document_id, md0.meeting_date, md0.jurs,
               ph.first_page, ph.matching_page_count, ph.matching_pages
          FROM matched_docs md0
          JOIN page_hits ph ON ph.document_id = md0.document_id
      ),
      totals AS (
        SELECT count(*)::bigint AS matching_documents,
               (SELECT count(DISTINCT city)::bigint
                  FROM (SELECT DISTINCT va0.jurs FROM verified_all va0) dj
                  CROSS JOIN LATERAL unnest(string_to_array(dj.jurs, ',')) city) AS matching_jurisdictions
          FROM verified_all
      ),
      listed_raw AS MATERIALIZED (
        SELECT va.document_id, va.meeting_date,
               va.first_page, va.matching_page_count, va.matching_pages,
               row_number() OVER (ORDER BY va.meeting_date DESC NULLS LAST, va.document_id) AS ordinal
          FROM verified_all va
         ORDER BY va.meeting_date DESC NULLS LAST, va.document_id
         LIMIT $9
      ),
      home_mtgs AS MATERIALIZED (
        SELECT hm.document_id, hm.home_meeting_id
          FROM (
            SELECT COALESCE(array_agg(lr.document_id), ARRAY[]::uuid[]) AS ids,
                   COALESCE(array_agg(lr.meeting_date), ARRAY[]::date[]) AS dates
              FROM listed_raw lr
          ) arr
          CROSS JOIN LATERAL public.document_home_meetings(arr.ids, arr.dates, $7, $8) hm
      ),
      listed AS MATERIALIZED (
        SELECT lr.document_id, lr.meeting_date, lr.first_page, lr.matching_page_count, lr.matching_pages,
               lr.ordinal, hm.home_meeting_id
          FROM listed_raw lr
          LEFT JOIN home_mtgs hm ON hm.document_id = lr.document_id
      ),
      grouped AS MATERIALIZED (
        SELECT l.document_id, l.meeting_date, l.first_page, l.matching_page_count, l.matching_pages,
               l.ordinal, l.home_meeting_id,
               min(l.ordinal) OVER meeting_group AS group_ordinal,
               row_number() OVER (meeting_group ORDER BY l.ordinal) AS match_rank,
               count(*) OVER meeting_group AS group_match_count
          FROM listed l
        WINDOW meeting_group AS (
          PARTITION BY l.home_meeting_id,
                       CASE WHEN l.home_meeting_id IS NULL THEN l.document_id END
        )
      ),
      counted AS (
        SELECT count(*)::bigint AS total_count,
               count(DISTINCT g.group_ordinal)::bigint AS total_groups
          FROM grouped g
      ),
      page_groups AS (
        SELECT DISTINCT g.group_ordinal
          FROM grouped g
         ORDER BY g.group_ordinal
        OFFSET $3 LIMIT $4
      ),
      shown AS MATERIALIZED (
        SELECT g.*
          FROM grouped g
          JOIN page_groups pg ON pg.group_ordinal = g.group_ordinal
         WHERE g.match_rank <= $10
      )
      SELECT
        d.title,
        s.document_id,
        s.first_page AS page_number,
        hd.snippet,
        0.0::real AS rank,
        counted.total_count,
        d.category,
        d.source,
        CASE WHEN d.category LIKE '%.transcript'
          THEN substring(dp.content from '\[(\d{1,2}:\d{2}(?::\d{2})?)\]') ELSE NULL END AS first_page_timestamp,
        CASE WHEN d.category LIKE '%.transcript'
          THEN public._compute_deep_link_seconds(dp.content, hd.snippet) ELSE NULL END AS deep_link_seconds,
        s.meeting_date,
        public.document_meeting_links(s.document_id, $7, $8) AS meeting_links,
        s.home_meeting_id,
        s.group_match_count,
        counted.total_groups,
        COALESCE(s.matching_pages, ARRAY[]::integer[]) AS matching_pages,
        COALESCE(s.matching_page_count, 0) AS matching_page_count,
        totals.matching_documents,
        totals.matching_jurisdictions,
        false AS matching_documents_capped
      FROM shown s
      JOIN public.documents d ON d.id = s.document_id
      LEFT JOIN public.document_pages dp
        ON dp.document_id = s.document_id
       AND dp.page_number = s.first_page
      CROSS JOIN counted
      CROSS JOIN totals
      CROSS JOIN LATERAL (
        SELECT ts_headline('english', dp.content, $1,
          'StartSel=<<, StopSel=>>, MaxWords=120, MinWords=80, ShortWord=3, MaxFragments=0') AS snippet
      ) hd
      ORDER BY s.group_ordinal, s.ordinal
      $query$
      USING v_tsquery, v_servable, p_offset, p_limit, v_servable_dates, v_servable_jurs,
            v_body_labels, c_floor_date, c_listed_documents, c_group_matches, c_match_pages,
            v_matched_ids;
      RETURN;
    END IF;

    RETURN QUERY EXECUTE $query$
    WITH matched_docs AS MATERIALIZED (
      SELECT s.document_id, s.meeting_date, s.jurs
        FROM unnest($2::uuid[], $5::date[], $6::text[]) s(document_id, meeting_date, jurs)
        JOIN unnest($12::uuid[]) m(document_id) ON m.document_id = s.document_id
    ),
    cand_ordered AS MATERIALIZED (
      SELECT md0.document_id, md0.meeting_date, md0.jurs
        FROM matched_docs md0
       ORDER BY md0.meeting_date DESC NULLS LAST, md0.document_id
       LIMIT $9
    ),
    cand_ids AS MATERIALIZED (
      SELECT COALESCE(array_agg(co.document_id), ARRAY[]::uuid[]) AS ids
        FROM cand_ordered co
    ),
    page_hits AS MATERIALIZED (
      SELECT dp.document_id,
             min(dp.page_number) AS first_page,
             count(*)::integer AS matching_page_count,
             (array_agg(dp.page_number ORDER BY dp.page_number))[1:$11] AS matching_pages
        FROM cand_ids ci
        JOIN public.document_pages dp
          ON dp.document_id = ANY(ci.ids)
         AND dp.content_tsv @@ $1
       GROUP BY dp.document_id
    ),
    listed_raw AS MATERIALIZED (
      SELECT co.document_id, co.meeting_date, co.jurs,
             ph.first_page, ph.matching_page_count, ph.matching_pages,
             row_number() OVER (ORDER BY co.meeting_date DESC NULLS LAST, co.document_id) AS ordinal
        FROM cand_ordered co
        JOIN page_hits ph ON ph.document_id = co.document_id
       ORDER BY co.meeting_date DESC NULLS LAST, co.document_id
    ),
    totals AS (
      SELECT count(*)::bigint AS matching_documents,
             (SELECT count(DISTINCT city)::bigint
                FROM (SELECT DISTINCT lr0.jurs FROM listed_raw lr0) dj
                CROSS JOIN LATERAL unnest(string_to_array(dj.jurs, ',')) city) AS matching_jurisdictions,
             (SELECT count(*) > $9 FROM matched_docs) AS matching_documents_capped
        FROM listed_raw
    ),
    home_mtgs AS MATERIALIZED (
      SELECT hm.document_id, hm.home_meeting_id
        FROM (
          SELECT COALESCE(array_agg(lr.document_id), ARRAY[]::uuid[]) AS ids,
                 COALESCE(array_agg(lr.meeting_date), ARRAY[]::date[]) AS dates
            FROM listed_raw lr
        ) arr
        CROSS JOIN LATERAL public.document_home_meetings(arr.ids, arr.dates, $7, $8) hm
    ),
    listed AS MATERIALIZED (
      SELECT lr.document_id, lr.meeting_date, lr.first_page, lr.matching_page_count, lr.matching_pages,
             lr.ordinal, hm.home_meeting_id
        FROM listed_raw lr
        LEFT JOIN home_mtgs hm ON hm.document_id = lr.document_id
    ),
    grouped AS MATERIALIZED (
      SELECT l.document_id, l.meeting_date, l.first_page, l.matching_page_count, l.matching_pages,
             l.ordinal, l.home_meeting_id,
             min(l.ordinal) OVER meeting_group AS group_ordinal,
             row_number() OVER (meeting_group ORDER BY l.ordinal) AS match_rank,
             count(*) OVER meeting_group AS group_match_count
        FROM listed l
      WINDOW meeting_group AS (
        PARTITION BY l.home_meeting_id,
                     CASE WHEN l.home_meeting_id IS NULL THEN l.document_id END
      )
    ),
    counted AS (
      SELECT count(*)::bigint AS total_count,
             count(DISTINCT g.group_ordinal)::bigint AS total_groups
        FROM grouped g
    ),
    page_groups AS (
      SELECT DISTINCT g.group_ordinal
        FROM grouped g
       ORDER BY g.group_ordinal
      OFFSET $3 LIMIT $4
    ),
    shown AS MATERIALIZED (
      SELECT g.*
        FROM grouped g
        JOIN page_groups pg ON pg.group_ordinal = g.group_ordinal
       WHERE g.match_rank <= $10
    )
    SELECT
      d.title,
      s.document_id,
      s.first_page AS page_number,
      hd.snippet,
      0.0::real AS rank,
      counted.total_count,
      d.category,
      d.source,
      CASE WHEN d.category LIKE '%.transcript'
        THEN substring(dp.content from '\[(\d{1,2}:\d{2}(?::\d{2})?)\]') ELSE NULL END AS first_page_timestamp,
      CASE WHEN d.category LIKE '%.transcript'
        THEN public._compute_deep_link_seconds(dp.content, hd.snippet) ELSE NULL END AS deep_link_seconds,
      s.meeting_date,
      public.document_meeting_links(s.document_id, $7, $8) AS meeting_links,
      s.home_meeting_id,
      s.group_match_count,
      counted.total_groups,
      COALESCE(s.matching_pages, ARRAY[]::integer[]) AS matching_pages,
      COALESCE(s.matching_page_count, 0) AS matching_page_count,
      totals.matching_documents,
      totals.matching_jurisdictions,
      totals.matching_documents_capped
    FROM shown s
    JOIN public.documents d ON d.id = s.document_id
    LEFT JOIN public.document_pages dp
      ON dp.document_id = s.document_id
     AND dp.page_number = s.first_page
    CROSS JOIN counted
    CROSS JOIN totals
    CROSS JOIN LATERAL (
      SELECT ts_headline('english', dp.content, $1,
        'StartSel=<<, StopSel=>>, MaxWords=120, MinWords=80, ShortWord=3, MaxFragments=0') AS snippet
    ) hd
    ORDER BY s.group_ordinal, s.ordinal
    $query$
    USING v_tsquery, v_servable, p_offset, p_limit, v_servable_dates, v_servable_jurs,
          v_body_labels, c_floor_date, c_listed_documents, c_group_matches, c_match_pages,
          v_matched_ids;
    RETURN;
  END IF;

  -- Above the broad threshold (5,000+ matching docs), force per-document
  -- index scans via document_pages_doc_page_unique so correlated multi-word
  -- queries (e.g. "accessory dwelling units") do not trigger corpus-wide GIN
  -- heap scans. Below it, scan idx_document_pages_tsv once and reuse
  -- keyword_pages_ranked for shown_page_stats.
  IF cardinality(v_matched_ids) >= c_broad_threshold THEN
    v_candidate_limit := LEAST(
      c_dense_documents,
      GREATEST(60, (COALESCE(p_offset, 0) + COALESCE(p_limit, 20)) * 3)
    );
    v_pages_per_doc := CASE WHEN cardinality(v_matched_ids) >= 50000 THEN 1 ELSE 2 END;
    v_keyword_pages_cte := $cte$
    keyword_pages AS (
      SELECT cd.document_id, cd.meeting_date, kp.page_number, kp.page_rank
        FROM candidate_docs cd
        CROSS JOIN LATERAL (
          SELECT dp.page_number, ts_rank(dp.content_tsv, $1) AS page_rank
            FROM public.document_pages dp
           WHERE dp.document_id = cd.document_id
             AND (dp.content_tsv || ''::tsvector) @@ $1
           ORDER BY dp.page_number
           LIMIT $6
        ) kp
    )
    $cte$;
    v_shown_stats_cte := $cte$
    shown_doc_ids AS MATERIALIZED (
      SELECT DISTINCT s.document_id FROM shown s
    ),
    shown_page_stats AS MATERIALIZED (
      SELECT sd.document_id,
             st.matching_page_count,
             st.matching_pages
        FROM shown_doc_ids sd
        CROSS JOIN LATERAL (
          SELECT count(*)::integer AS matching_page_count,
                 (array_agg(dp.page_number ORDER BY dp.page_number))[1:$12] AS matching_pages
            FROM public.document_pages dp
           WHERE dp.document_id = sd.document_id
             AND (dp.content_tsv || ''::tsvector) @@ $1
        ) st
    )
    $cte$;
  ELSE
    v_candidate_limit := c_dense_documents;
    v_pages_per_doc := c_pages_per_dense;
    v_keyword_pages_cte := $cte$
    candidate_doc_ids AS MATERIALIZED (
      SELECT COALESCE(array_agg(cd.document_id), ARRAY[]::uuid[]) AS ids
        FROM candidate_docs cd
    ),
    keyword_pages_ranked AS MATERIALIZED (
      SELECT dp.document_id, dp.page_number, dp.content_tsv,
             row_number() OVER (PARTITION BY dp.document_id ORDER BY dp.page_number) AS rn
        FROM candidate_doc_ids cdi
        JOIN public.document_pages dp
          ON dp.document_id = ANY(cdi.ids)
         AND dp.content_tsv @@ $1
    ),
    keyword_pages AS (
      SELECT kp.document_id, cd.meeting_date, kp.page_number,
             ts_rank(kp.content_tsv, $1) AS page_rank
        FROM keyword_pages_ranked kp
        JOIN candidate_docs cd ON cd.document_id = kp.document_id
       WHERE kp.rn <= $6
    )
    $cte$;
    v_shown_stats_cte := $cte$
    shown_page_stats AS MATERIALIZED (
      SELECT kp.document_id,
             count(*)::integer AS matching_page_count,
             (array_agg(kp.page_number ORDER BY kp.page_number))[1:$12] AS matching_pages
        FROM keyword_pages_ranked kp
       WHERE kp.document_id IN (SELECT s.document_id FROM shown s)
       GROUP BY kp.document_id
    )
    $cte$;
  END IF;

  RETURN QUERY EXECUTE format($query$
  WITH matched_docs AS MATERIALIZED (
    SELECT s.document_id, s.meeting_date, s.jurs
      FROM unnest($2::uuid[], $7::date[], $8::text[]) s(document_id, meeting_date, jurs)
      JOIN unnest($13::uuid[]) m(document_id) ON m.document_id = s.document_id
  ),
  totals AS (
    SELECT count(*)::bigint AS matching_documents,
           (SELECT count(DISTINCT city)::bigint
              FROM (SELECT DISTINCT md0.jurs FROM matched_docs md0) dj
              CROSS JOIN LATERAL unnest(string_to_array(dj.jurs, ',')) city) AS matching_jurisdictions
      FROM matched_docs
  ),
  candidate_docs AS MATERIALIZED (
    SELECT md.document_id, md.meeting_date
      FROM matched_docs md
     ORDER BY md.meeting_date DESC NULLS LAST, md.document_id
     LIMIT $5
  ),
  %s,
  keyword AS (
    SELECT kp.document_id, kp.meeting_date, kp.page_number,
           ROW_NUMBER() OVER (
             ORDER BY kp.page_rank DESC, kp.document_id, kp.page_number
           ) AS keyword_rank
      FROM keyword_pages kp
  ),
  ranked AS (
    SELECT k.document_id, k.meeting_date, k.page_number,
           (3.0 / (60 + k.keyword_rank))::real AS rrf_score,
           ROW_NUMBER() OVER (
             PARTITION BY k.document_id
             ORDER BY k.keyword_rank ASC, k.page_number ASC
           ) AS doc_rn
      FROM keyword k
  ),
  deduped_raw AS MATERIALIZED (
    SELECT r.document_id, r.page_number, r.rrf_score, r.meeting_date,
           row_number() OVER (
             ORDER BY r.rrf_score DESC, r.meeting_date DESC NULLS LAST, r.document_id
           ) AS ordinal
      FROM ranked r
     WHERE r.doc_rn = 1
  ),
  home_mtgs AS MATERIALIZED (
    SELECT hm.document_id, hm.home_meeting_id
      FROM (
        SELECT COALESCE(array_agg(dr.document_id), ARRAY[]::uuid[]) AS ids,
               COALESCE(array_agg(dr.meeting_date), ARRAY[]::date[]) AS dates
          FROM deduped_raw dr
      ) arr
      CROSS JOIN LATERAL public.document_home_meetings(arr.ids, arr.dates, $9, $10) hm
  ),
  deduped AS MATERIALIZED (
    SELECT dr.document_id, dr.page_number, dr.rrf_score, dr.meeting_date, dr.ordinal,
           hm.home_meeting_id
      FROM deduped_raw dr
      LEFT JOIN home_mtgs hm ON hm.document_id = dr.document_id
  ),
  grouped AS MATERIALIZED (
    SELECT d.document_id, d.page_number, d.rrf_score, d.meeting_date, d.ordinal, d.home_meeting_id,
           min(d.ordinal) OVER meeting_group AS group_ordinal,
           row_number() OVER (meeting_group ORDER BY d.ordinal) AS match_rank,
           count(*) OVER meeting_group AS group_match_count
      FROM deduped d
    WINDOW meeting_group AS (
      PARTITION BY d.home_meeting_id,
                   CASE WHEN d.home_meeting_id IS NULL THEN d.document_id END
    )
  ),
  counted AS (
    SELECT count(*)::bigint AS total_count,
           count(DISTINCT g.group_ordinal)::bigint AS total_groups
      FROM grouped g
  ),
  page_groups AS (
    SELECT DISTINCT g.group_ordinal
      FROM grouped g
     ORDER BY g.group_ordinal
    OFFSET $3 LIMIT $4
  ),
  shown AS MATERIALIZED (
    SELECT g.*
      FROM grouped g
      JOIN page_groups pg ON pg.group_ordinal = g.group_ordinal
     WHERE g.match_rank <= $11
  ),
  %s
  SELECT
    d.title,
    s.document_id,
    s.page_number,
    hd.snippet,
    s.rrf_score AS rank,
    counted.total_count,
    d.category,
    d.source,
    CASE WHEN d.category LIKE '%%.transcript'
      THEN substring(dp.content from '\[(\d{1,2}:\d{2}(?::\d{2})?)\]') ELSE NULL END AS first_page_timestamp,
    CASE WHEN d.category LIKE '%%.transcript'
      THEN public._compute_deep_link_seconds(dp.content, hd.snippet) ELSE NULL END AS deep_link_seconds,
    s.meeting_date,
    public.document_meeting_links(s.document_id, $9, $10) AS meeting_links,
    s.home_meeting_id,
    s.group_match_count,
    counted.total_groups,
    COALESCE(sps.matching_pages, ARRAY[]::integer[]) AS matching_pages,
    COALESCE(sps.matching_page_count, 0) AS matching_page_count,
    totals.matching_documents,
    totals.matching_jurisdictions,
    false AS matching_documents_capped
  FROM shown s
  JOIN public.documents d ON d.id = s.document_id
  LEFT JOIN shown_page_stats sps ON sps.document_id = s.document_id
  LEFT JOIN public.document_pages dp
    ON dp.document_id = s.document_id
   AND dp.page_number = s.page_number
  CROSS JOIN counted
  CROSS JOIN totals
  CROSS JOIN LATERAL (
    SELECT ts_headline('english', dp.content, $1,
      'StartSel=<<, StopSel=>>, MaxWords=120, MinWords=80, ShortWord=3, MaxFragments=0') AS snippet
  ) hd
  ORDER BY s.group_ordinal, s.ordinal
  $query$, v_keyword_pages_cte, v_shown_stats_cte)
  USING v_tsquery, v_servable, p_offset, p_limit,
        v_candidate_limit, v_pages_per_doc,
        v_servable_dates, v_servable_jurs, v_body_labels, c_floor_date,
        c_group_matches, c_match_pages, v_matched_ids;
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_search(text, integer, integer, date, text, text[], text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_search(text, integer, integer, date, text, text[], text, text[], text) TO archive_reader;

COMMIT;

-- Single-tenant public archive catalog with recorded-sitting
-- freshness for minutes categories (oldest_meeting_date, newest_meeting_date).
CREATE OR REPLACE FUNCTION public.archive_catalog(
  p_allowed_categories text[]
) RETURNS TABLE(
  level text,
  category text,
  jurisdiction text,
  body text,
  documents integer,
  oldest_meeting_date text,
  newest_meeting_date text,
  last_ingested_at text
)
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_catalog', 'pg_temp'
SET jit TO 'off'
AS $function$
DECLARE
  c_floor_date CONSTANT DATE := DATE '2020-01-01';
BEGIN
  IF p_allowed_categories IS NULL OR cardinality(p_allowed_categories) = 0 THEN
    RAISE EXCEPTION
      'archive_catalog: p_allowed_categories must be a non-empty allowlist';
  END IF;

  RETURN QUERY
  WITH verified_minutes AS MATERIALIZED (
    SELECT vm.document_id,
           bool_or(vm.verified_meeting_date = vm.document_meeting_date) AS canonical_verified,
           min(vm.verified_meeting_date) FILTER (WHERE vm.verified_meeting_date >= c_floor_date) AS min_sitting_date,
           max(vm.verified_meeting_date) FILTER (WHERE vm.verified_meeting_date >= c_floor_date) AS max_sitting_date
      FROM public.document_verified_minutes_checks(NULL) vm
     GROUP BY vm.document_id
  ),
  servable AS MATERIALIZED (
    SELECT d.id,
           d.category AS doc_category,
           d.meeting_date AS doc_meeting_date,
           CASE
             WHEN d.category LIKE '%.minutes' THEN vm.min_sitting_date
             ELSE d.meeting_date
           END AS oldest_date,
           CASE
             WHEN d.category LIKE '%.minutes' THEN vm.max_sitting_date
             ELSE d.meeting_date
           END AS newest_date,
           d.created_at,
           split_part(d.category, '.', 1) AS doc_jurisdiction,
           split_part(d.category, '.', 2) AS doc_body
      FROM public.documents d
      LEFT JOIN verified_minutes vm
        ON d.category LIKE '%.minutes'
       AND vm.document_id = d.id
     WHERE d.category = ANY (p_allowed_categories)
       AND (
         (d.category NOT LIKE '%.minutes' AND d.meeting_date >= c_floor_date)
         OR (
           d.category LIKE '%.minutes'
           AND COALESCE(vm.canonical_verified, false)
           AND vm.max_sitting_date IS NOT NULL
         )
       )
  ),
  links AS MATERIALIZED (
    SELECT s.id,
           l.category AS link_category,
           CASE
             WHEN l.category LIKE '%.minutes' THEN vm.min_sitting_date
             ELSE s.doc_meeting_date
           END AS oldest_date,
           CASE
             WHEN l.category LIKE '%.minutes' THEN vm.max_sitting_date
             ELSE s.doc_meeting_date
           END AS newest_date,
           s.created_at,
           s.doc_jurisdiction AS s_jur,
           s.doc_body AS s_body,
           split_part(l.category, '.', 1) AS l_jur,
           split_part(l.category, '.', 2) AS l_body
      FROM servable s
      JOIN public.document_category_links l ON l.document_id = s.id
      LEFT JOIN verified_minutes vm
        ON l.category LIKE '%.minutes'
       AND vm.document_id = s.id
     WHERE l.category = ANY (p_allowed_categories)
       AND (l.category NOT LIKE '%.minutes' OR vm.max_sitting_date IS NOT NULL)
       AND l.category <> s.doc_category
  ),
  cat_rows AS (
    SELECT 'category'::text AS out_level,
           f.out_category,
           NULL::text AS out_jurisdiction,
           NULL::text AS out_body,
           COUNT(*)::INT AS out_documents,
           to_char(MIN(f.oldest_date), 'YYYY-MM-DD') AS out_oldest_meeting_date,
           to_char(MAX(f.newest_date), 'YYYY-MM-DD') AS out_newest_meeting_date,
           to_char(MAX(f.created_at) AT TIME ZONE 'UTC',
                   'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS out_last_ingested_at
      FROM (
        SELECT s.doc_category AS out_category, s.oldest_date, s.newest_date, s.created_at
          FROM servable s
        UNION ALL
        SELECT lk.link_category AS out_category, lk.oldest_date, lk.newest_date, lk.created_at
          FROM links lk
      ) f
     GROUP BY f.out_category
  ),
  cross_body_links AS (
    SELECT lk.id,
           lk.l_jur AS out_jurisdiction,
           lk.l_body AS out_body,
           MIN(lk.oldest_date) AS oldest_date,
           MAX(lk.newest_date) AS newest_date,
           lk.created_at
      FROM links lk
     WHERE lk.l_jur <> lk.s_jur OR lk.l_body <> lk.s_body
     GROUP BY lk.id, lk.l_jur, lk.l_body, lk.created_at
  ),
  body_rows AS (
    SELECT 'body'::text AS out_level,
           NULL::text AS out_category,
           bp.out_jurisdiction,
           bp.out_body,
           COUNT(*)::INT AS out_documents,
           to_char(MIN(bp.oldest_date), 'YYYY-MM-DD') AS out_oldest_meeting_date,
           to_char(MAX(bp.newest_date), 'YYYY-MM-DD') AS out_newest_meeting_date,
           to_char(MAX(bp.created_at) AT TIME ZONE 'UTC',
                   'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS out_last_ingested_at
      FROM (
        SELECT s.doc_jurisdiction AS out_jurisdiction,
               s.doc_body AS out_body,
               s.oldest_date,
               s.newest_date,
               s.created_at
          FROM servable s
        UNION ALL
        SELECT cbl.out_jurisdiction,
               cbl.out_body,
               cbl.oldest_date,
               cbl.newest_date,
               cbl.created_at
          FROM cross_body_links cbl
      ) bp
     GROUP BY bp.out_jurisdiction, bp.out_body
  ),
  cross_jur_links AS (
    SELECT lk.id,
           lk.l_jur AS out_jurisdiction,
           MIN(lk.oldest_date) AS oldest_date,
           MAX(lk.newest_date) AS newest_date,
           lk.created_at
      FROM links lk
     WHERE lk.l_jur <> lk.s_jur
     GROUP BY lk.id, lk.l_jur, lk.created_at
  ),
  jur_rows AS (
    SELECT 'jurisdiction'::text AS out_level,
           NULL::text AS out_category,
           jp.out_jurisdiction,
           NULL::text AS out_body,
           COUNT(*)::INT AS out_documents,
           to_char(MIN(jp.oldest_date), 'YYYY-MM-DD') AS out_oldest_meeting_date,
           to_char(MAX(jp.newest_date), 'YYYY-MM-DD') AS out_newest_meeting_date,
           to_char(MAX(jp.created_at) AT TIME ZONE 'UTC',
                   'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS out_last_ingested_at
      FROM (
        SELECT s.doc_jurisdiction AS out_jurisdiction,
               s.oldest_date,
               s.newest_date,
               s.created_at
          FROM servable s
        UNION ALL
        SELECT cjl.out_jurisdiction,
               cjl.oldest_date,
               cjl.newest_date,
               cjl.created_at
          FROM cross_jur_links cjl
      ) jp
     GROUP BY jp.out_jurisdiction
  ),
  all_row AS (
    SELECT 'all'::text AS out_level,
           NULL::text AS out_category,
           NULL::text AS out_jurisdiction,
           NULL::text AS out_body,
           COUNT(*)::INT AS out_documents,
           to_char(MIN(s.oldest_date), 'YYYY-MM-DD') AS out_oldest_meeting_date,
           to_char(MAX(s.newest_date), 'YYYY-MM-DD') AS out_newest_meeting_date,
           to_char(MAX(s.created_at) AT TIME ZONE 'UTC',
                   'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS out_last_ingested_at
      FROM servable s
  )
  SELECT out_rows.out_level,
         out_rows.out_category,
         out_rows.out_jurisdiction,
         out_rows.out_body,
         out_rows.out_documents,
         out_rows.out_oldest_meeting_date,
         out_rows.out_newest_meeting_date,
         out_rows.out_last_ingested_at
    FROM (
      SELECT * FROM all_row
      UNION ALL
      SELECT * FROM jur_rows
      UNION ALL
      SELECT * FROM body_rows
      UNION ALL
      SELECT * FROM cat_rows
    ) out_rows
   ORDER BY out_rows.out_category NULLS FIRST,
            out_rows.out_jurisdiction NULLS FIRST,
            out_rows.out_body NULLS FIRST;
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_catalog(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_catalog(text[]) TO archive_reader;
