\set ON_ERROR_STOP on

\if :{?page_chars}
\else
\set page_chars 3200
\endif

\if :{?title}
\else
\set title ''
\endif

\if :{?dry_run}
\else
\set dry_run 0
\endif

SELECT set_config('lt.meeting_id', :'meeting_id', true),
       set_config('lt.source_url', :'source_url', true),
       set_config('lt.title', :'title', true),
       set_config('lt.page_chars', :'page_chars', true),
       set_config('lt.dry_run', :'dry_run', true);

DO $load_transcript$
DECLARE
  v_meeting_id integer := NULLIF(current_setting('lt.meeting_id'), '')::integer;
  v_source_url text := trim(current_setting('lt.source_url'));
  v_title_override text := trim(current_setting('lt.title'));
  v_page_chars integer := GREATEST(200, current_setting('lt.page_chars')::integer);
  v_dry_run integer := current_setting('lt.dry_run')::integer;
  v_jurisdiction text;
  v_body_name text;
  v_body_slug text;
  v_tenant_id uuid;
  v_date date;
  v_existing_doc uuid;
  v_prev_video_url text;
  v_category text;
  v_title text;
  v_city_label text;
  v_body_label text;
  v_day integer;
  v_ord text;
  v_doc_id uuid;
  v_page_count integer := 0;
  v_content_hash text;
  v_updated integer;
  v_doc_tsv tsvector;
  v_tsv_generated boolean;
  v_cur_lines text[] := '{}';
  v_cur_len integer := 0;
  v_page_start integer := NULL;
  v_page_end integer := NULL;
  v_seg record;
  v_corr record;
  v_corr_hits integer;
  v_line text;
  v_sec integer;
  v_end_sec integer;
  v_hms text;
  v_end_hms text;
  v_prev_marker text := NULL;
  v_pages text[] := '{}';
BEGIN
  IF v_meeting_id IS NULL THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_INVALID: meeting_id is required';
  END IF;
  IF v_source_url = '' THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_INVALID: source_url is required';
  END IF;

  SELECT b.jurisdiction, b.name, b.slug, b.tenant_id, m.date, m.transcript_vault_id, m.video_url
    INTO v_jurisdiction, v_body_name, v_body_slug, v_tenant_id, v_date, v_existing_doc, v_prev_video_url
    FROM public.mtg_meetings m
    JOIN public.mtg_bodies b ON b.id = m.body_id
   WHERE m.id = v_meeting_id
   FOR UPDATE OF m;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_NOT_FOUND: meeting_id=% does not exist', v_meeting_id;
  END IF;

  IF v_existing_doc IS NOT NULL THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_DUPLICATE: meeting_id=% already has transcript_vault_id=%', v_meeting_id, v_existing_doc;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM _lt_raw_json) THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_EMPTY: no transcript JSON rows loaded';
  END IF;

  v_category := v_jurisdiction || '.' || COALESCE(NULLIF(v_body_slug, ''), 'council') || '.transcript';

  IF EXISTS (
    SELECT 1
      FROM public.documents d
     WHERE d.category = v_category
       AND (d.meeting_date = v_date OR d.metadata->>'meetingId' = v_meeting_id::text)
  ) THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_UNLINKED_DUPLICATE: category=% date=% meeting_id=% already has a transcript document',
      v_category, v_date, v_meeting_id;
  END IF;

  v_city_label := CASE
    WHEN v_jurisdiction = 'gardengrove' THEN 'Garden Grove'
    ELSE regexp_replace(initcap(replace(v_jurisdiction, '-', ' ')), '\mOf\M', 'of', 'g')
  END;
  v_body_label := CASE
    WHEN COALESCE(NULLIF(v_body_slug, ''), 'council') = 'council' THEN 'Council'
    ELSE COALESCE(NULLIF(v_body_name, ''), initcap(replace(v_body_slug, '-', ' ')))
  END;

  INSERT INTO public.document_categories (slug, jurisdiction, body, doc_type, description, created_at)
  VALUES (
    v_category,
    v_jurisdiction,
    COALESCE(NULLIF(v_body_slug, ''), 'council'),
    'transcript',
    v_city_label || ' ' || COALESCE(NULLIF(v_body_name, ''), 'City Council') || ' meeting transcript',
    now()
  )
  ON CONFLICT (slug) DO NOTHING;

  CREATE TEMP TABLE _lt_segs (
    seq integer NOT NULL,
    start_sec double precision NOT NULL,
    end_sec double precision NOT NULL,
    txt text NOT NULL
  ) ON COMMIT DROP;

  INSERT INTO _lt_segs (seq, start_sec, end_sec, txt)
  SELECT
    ordinality::integer,
    (elem->>'start')::double precision,
    (elem->>'end')::double precision,
    btrim(elem->>'text')
  FROM _lt_raw_json r
  CROSS JOIN LATERAL jsonb_array_elements(r.payload->'segments') WITH ORDINALITY AS elem(elem, ordinality)
  WHERE btrim(COALESCE(elem->>'text', '')) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM _lt_silences s
      WHERE ((elem->>'start')::double precision + (elem->>'end')::double precision) / 2.0
            BETWEEN s.start_sec + 1.5 AND s.end_sec - 1.5
    )
  UNION ALL
  SELECT
    0,
    s.start_sec,
    s.end_sec,
    '[no sound]'::text
  FROM _lt_silences s;

  FOR v_corr IN
    SELECT time_sec, heard_text, right_text, minutes_ref FROM _lt_corrections
  LOOP
    IF v_corr.heard_text = '' THEN
      RAISE EXCEPTION 'LOAD_TRANSCRIPT_CORRECTION_INVALID: empty heard_text at time_sec=%', v_corr.time_sec;
    END IF;
    UPDATE _lt_segs
       SET txt = replace(txt, v_corr.heard_text, v_corr.right_text)
     WHERE seq > 0
       AND GREATEST(0, floor(start_sec)::integer) = v_corr.time_sec
       AND strpos(txt, v_corr.heard_text) > 0;
    GET DIAGNOSTICS v_corr_hits = ROW_COUNT;
    IF v_corr_hits = 0 THEN
      RAISE EXCEPTION 'LOAD_TRANSCRIPT_CORRECTION_MISS: time_sec=% heard_text=% not found (ref: %)',
        v_corr.time_sec, v_corr.heard_text, v_corr.minutes_ref;
    END IF;
  END LOOP;

  FOR v_seg IN
    SELECT start_sec, end_sec, txt FROM _lt_segs ORDER BY start_sec, seq, end_sec
  LOOP
    IF v_seg.txt = '[no sound]' THEN
      IF v_prev_marker = v_seg.txt THEN
        CONTINUE;
      END IF;
      v_prev_marker := v_seg.txt;
    ELSE
      v_prev_marker := NULL;
    END IF;

    v_sec := GREATEST(0, floor(v_seg.start_sec)::integer);
    v_end_sec := GREATEST(v_sec, floor(v_seg.end_sec)::integer);
    v_hms := lpad((v_sec / 3600)::text, 2, '0') || ':' ||
             lpad(((v_sec % 3600) / 60)::text, 2, '0') || ':' ||
             lpad((v_sec % 60)::text, 2, '0');
    v_line := '[' || v_hms || '] ' || v_seg.txt;

    IF cardinality(v_cur_lines) > 0 AND v_cur_len + length(v_line) + 1 > v_page_chars THEN
      v_end_hms := lpad((v_page_end / 3600)::text, 2, '0') || ':' ||
                   lpad(((v_page_end % 3600) / 60)::text, 2, '0') || ':' ||
                   lpad((v_page_end % 60)::text, 2, '0');
      v_pages := array_append(
        v_pages,
        '[' || lpad((v_page_start / 3600)::text, 2, '0') || ':' ||
               lpad(((v_page_start % 3600) / 60)::text, 2, '0') || ':' ||
               lpad((v_page_start % 60)::text, 2, '0') ||
        ' - ' || v_end_hms || E']\n\n' || array_to_string(v_cur_lines, E'\n')
      );
      v_cur_lines := '{}';
      v_cur_len := 0;
      v_page_start := NULL;
      v_page_end := NULL;
    END IF;

    IF v_page_start IS NULL THEN
      v_page_start := v_sec;
    END IF;
    v_page_end := GREATEST(COALESCE(v_page_end, v_end_sec), v_end_sec);
    v_cur_lines := array_append(v_cur_lines, v_line);
    v_cur_len := v_cur_len + length(v_line) + 1;
  END LOOP;

  IF cardinality(v_cur_lines) > 0 THEN
    v_end_hms := lpad((v_page_end / 3600)::text, 2, '0') || ':' ||
                 lpad(((v_page_end % 3600) / 60)::text, 2, '0') || ':' ||
                 lpad((v_page_end % 60)::text, 2, '0');
    v_pages := array_append(
      v_pages,
      '[' || lpad((v_page_start / 3600)::text, 2, '0') || ':' ||
             lpad(((v_page_start % 3600) / 60)::text, 2, '0') || ':' ||
             lpad((v_page_start % 60)::text, 2, '0') ||
      ' - ' || v_end_hms || E']\n\n' || array_to_string(v_cur_lines, E'\n')
    );
  END IF;

  v_page_count := COALESCE(cardinality(v_pages), 0);
  IF v_page_count = 0 THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_EMPTY: produced 0 pages for meeting_id=%', v_meeting_id;
  END IF;

  v_content_hash := encode(sha256(convert_to(array_to_string(v_pages, E'\n\n'), 'UTF8')), 'hex');

  IF v_title_override <> '' THEN
    v_title := v_title_override;
  ELSE
    v_day := extract(day FROM v_date)::integer;
    v_ord := CASE
      WHEN v_day % 100 BETWEEN 11 AND 13 THEN 'th'
      WHEN v_day % 10 = 1 THEN 'st'
      WHEN v_day % 10 = 2 THEN 'nd'
      WHEN v_day % 10 = 3 THEN 'rd'
      ELSE 'th'
    END;
    v_title := v_city_label || ' ' || v_body_label || ' — Transcript — ' ||
               btrim(to_char(v_date, 'FMMonth')) || ' ' ||
               v_day::text || v_ord || ', ' || to_char(v_date, 'YYYY');
  END IF;

  v_doc_id := gen_random_uuid();

  INSERT INTO public.documents (
    id, tenant_id, title, source, page_count, format, category,
    created_at, metadata, content_hash, meeting_date,
    content_revision, minutes_rule_version, doc_tsv
  )
  VALUES (
    v_doc_id,
    v_tenant_id,
    v_title,
    v_source_url,
    v_page_count,
    'txt',
    v_category,
    now(),
    jsonb_build_object(
      'date', to_char(v_date, 'YYYY-MM-DD'),
      'bodyName', COALESCE(NULLIF(v_body_name, ''), 'City Council'),
      'meetingId', v_meeting_id,
      'loadedBy', 'load-transcript',
      'previousVideoUrl', v_prev_video_url
    ),
    v_content_hash,
    v_date,
    1,
    0,
    ''::tsvector
  );

  SELECT (a.attgenerated <> '')
    INTO v_tsv_generated
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relname = 'document_pages'
     AND a.attname = 'content_tsv'
     AND NOT a.attisdropped;

  IF COALESCE(v_tsv_generated, false) THEN
    INSERT INTO public.document_pages (id, document_id, page_number, content, tenant_id)
    SELECT gen_random_uuid(), v_doc_id, ord::integer, page_text, v_tenant_id
    FROM unnest(v_pages) WITH ORDINALITY AS p(page_text, ord);
  ELSE
    INSERT INTO public.document_pages (id, document_id, page_number, content, content_tsv, tenant_id)
    SELECT gen_random_uuid(), v_doc_id, ord::integer, page_text, to_tsvector('english', page_text), v_tenant_id
    FROM unnest(v_pages) WITH ORDINALITY AS p(page_text, ord);
  END IF;

  SELECT doc_tsv INTO v_doc_tsv FROM public.documents WHERE id = v_doc_id;
  IF v_doc_tsv IS NULL OR v_doc_tsv = ''::tsvector THEN
    UPDATE public.documents d
       SET doc_tsv = COALESCE(
         (
           SELECT array_to_tsvector(array_agg(DISTINCT u.lexeme))
             FROM public.document_pages p
             CROSS JOIN LATERAL unnest(p.content_tsv) AS u
            WHERE p.document_id = d.id
              AND p.content_tsv IS NOT NULL
         ),
         ''::tsvector
       )
     WHERE d.id = v_doc_id;
    SELECT doc_tsv INTO v_doc_tsv FROM public.documents WHERE id = v_doc_id;
  END IF;

  IF v_doc_tsv IS NULL OR v_doc_tsv = ''::tsvector THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_EMPTY_TSV: doc_tsv is empty for doc_id=%', v_doc_id;
  END IF;

  UPDATE public.mtg_meetings
     SET transcript_vault_id = v_doc_id,
         video_url = v_source_url
   WHERE id = v_meeting_id
     AND transcript_vault_id IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'LOAD_TRANSCRIPT_LINK_FAILED: expected 1 meeting row updated, got %', v_updated;
  END IF;

  RAISE NOTICE 'LOAD_TRANSCRIPT_OK meeting_id=% doc_id=% category=% pages=% content_hash=% dry_run=%',
    v_meeting_id, v_doc_id, v_category, v_page_count, v_content_hash, v_dry_run;
END
$load_transcript$;

\if :dry_run
ROLLBACK;
\else
COMMIT;
\endif
