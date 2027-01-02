\set ON_ERROR_STOP on

INSERT INTO public.mtg_bodies (id, tenant_id, name, slug, body_type, platform, jurisdiction)
VALUES
  (99001, '00000000-0000-0000-0000-000000000009', 'City Council', 'council', 'council', 'granicus', 'city-of-orange'),
  (99002, '00000000-0000-0000-0000-000000000009', 'Planning Commission', 'planning-commission', 'commission', 'granicus', 'example-city'),
  (99003, '00000000-0000-0000-0000-000000000009', 'City Council', 'council', 'council', 'granicus', 'gardengrove');

INSERT INTO public.mtg_meetings (id, body_id, date, meeting_type, name, video_url, agenda_status, is_primary)
VALUES
  (99001, 99001, '2026-04-07', 'regular', 'Regular Meeting', 'https://example.invalid/old-video', 'parsed', true),
  (99002, 99002, '2026-04-08', 'regular', 'Planning Meeting', NULL, 'parsed', true),
  (99003, 99001, '2026-04-14', 'regular', 'Foreign Transcript Meeting', NULL, 'parsed', true),
  (99004, 99003, '2026-04-09', 'regular', 'Garden Grove Meeting', NULL, 'parsed', true);

\i schema/load_transcript_stage.sql
COPY _lt_raw_json (payload) FROM STDIN WITH (FORMAT csv, QUOTE E'\x01', DELIMITER E'\x02');
{"segments":[{"start":1,"end":8,"text":"Council Member Still, how do you vote?"},{"start":10,"end":45,"text":"Thank you."},{"start":55,"end":56,"text":"Aye."},{"start":56,"end":57,"text":"Aye."},{"start":57,"end":58,"text":"Aye."},{"start":58,"end":59,"text":"Aye."},{"start":59,"end":60,"text":"Aye."},{"start":65,"end":75,"text":"Council members still have questions and council members more often agree."},{"start":80,"end":95,"text":"Mr. Vane from Brookdale, then Ms. Alverez, who lives on Cedarbox Lane, spoke on the long parks proposal to force a second page."}]}
\.
COPY _lt_silences (start_sec, end_sec) FROM STDIN WITH (FORMAT text);
10.0	50.0
\.
COPY _lt_corrections (time_sec, heard_text, right_text, minutes_ref) FROM STDIN WITH (FORMAT csv, HEADER true, DELIMITER E'\t', QUOTE E'\x01');
time_sec	heard_text	right_text	minutes_ref
1	Council Member Still	Council Member Stilton	Example City Minutes 2026-04-07 p.1
\.

\set meeting_id 99001
\set source_url 'https://example.invalid/watch?v=synthetic1'
\set title ''
\set page_chars 200
\set dry_run 1
\i schema/load_transcript.sql

DO $$
DECLARE
  v_cnt integer;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.documents WHERE category = 'city-of-orange.council.transcript';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'DRY_RUN_LEAKED: expected 0 docs after dry_run=1, got %', v_cnt;
  END IF;
END $$;

\i schema/load_transcript_stage.sql
COPY _lt_raw_json (payload) FROM STDIN WITH (FORMAT csv, QUOTE E'\x01', DELIMITER E'\x02');
{"segments":[{"start":1,"end":8,"text":"Council Member Still, how do you vote?"},{"start":10,"end":45,"text":"Thank you."},{"start":55,"end":56,"text":"Aye."},{"start":56,"end":57,"text":"Aye."},{"start":57,"end":58,"text":"Aye."},{"start":58,"end":59,"text":"Aye."},{"start":59,"end":60,"text":"Aye."},{"start":65,"end":75,"text":"Council members still have questions and council members more often agree."},{"start":80,"end":95,"text":"Mr. Vane from Brookdale, then Ms. Alverez, who lives on Cedarbox Lane, spoke on the long parks proposal to force a second page."}]}
\.
COPY _lt_silences (start_sec, end_sec) FROM STDIN WITH (FORMAT text);
10.0	50.0
\.
COPY _lt_corrections (time_sec, heard_text, right_text, minutes_ref) FROM STDIN WITH (FORMAT csv, HEADER true, DELIMITER E'\t', QUOTE E'\x01');
time_sec	heard_text	right_text	minutes_ref
1	Council Member Still	Council Member Stilton	Example City Minutes 2026-04-07 p.1
\.

\set dry_run 0
\i schema/load_transcript.sql

DO $$
DECLARE
  v_doc record;
  v_all text;
  v_pages integer;
  v_ayes integer;
BEGIN
  SELECT d.id, d.title, d.page_count, d.category, d.doc_tsv, d.metadata, m.transcript_vault_id, m.video_url
    INTO v_doc
    FROM public.mtg_meetings m
    JOIN public.documents d ON d.id = m.transcript_vault_id
   WHERE m.id = 99001;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMMIT_MISSING: meeting 99001 not linked to document';
  END IF;
  IF v_doc.title <> 'City of Orange Council — Transcript — April 7th, 2026' THEN
    RAISE EXCEPTION 'TITLE_MISMATCH: got %', v_doc.title;
  END IF;
  IF v_doc.page_count < 2 THEN
    RAISE EXCEPTION 'PAGE_SPLIT_FAILED: expected >= 2 pages, got %', v_doc.page_count;
  END IF;
  IF v_doc.metadata->>'loadedBy' <> 'load-transcript' OR v_doc.metadata->>'previousVideoUrl' <> 'https://example.invalid/old-video' THEN
    RAISE EXCEPTION 'METADATA_MISMATCH: %', v_doc.metadata;
  END IF;

  SELECT count(*), string_agg(content, E'\n' ORDER BY page_number)
    INTO v_pages, v_all
    FROM public.document_pages
   WHERE document_id = v_doc.id;

  IF v_pages <> v_doc.page_count THEN
    RAISE EXCEPTION 'PAGE_COUNT_MISMATCH: doc=% actual=%', v_doc.page_count, v_pages;
  END IF;
  IF v_all NOT LIKE '%[00:00:01] Council Member Stilton, how do you vote?%' THEN
    RAISE EXCEPTION 'EXACT_CORRECTION_MISSING: %', v_all;
  END IF;
  IF v_all NOT LIKE '%[00:00:10] [no sound]%' THEN
    RAISE EXCEPTION 'SILENCE_MARK_MISSING: %', v_all;
  END IF;
  SELECT count(*) INTO v_ayes FROM regexp_matches(v_all, '\[00:00:5[5-9]\] Aye\.', 'g');
  IF v_ayes <> 5 THEN
    RAISE EXCEPTION 'ROLL_CALL_LOST: expected 5 Aye lines, got %', v_ayes;
  END IF;
  IF v_all NOT LIKE '%Council members still have questions and council members more often agree.%' THEN
    RAISE EXCEPTION 'COMMON_WORDS_ALTERED: %', v_all;
  END IF;
  IF v_all NOT LIKE '%Mr. Vane from Brookdale, then Ms. Alverez, who lives on Cedarbox Lane%' THEN
    RAISE EXCEPTION 'OTHER_PEOPLE_RENAMED: %', v_all;
  END IF;
  IF NOT (v_doc.doc_tsv @@ to_tsquery('english', 'stilton & parks')) THEN
    RAISE EXCEPTION 'DOC_TSV_MISSING_TOKENS';
  END IF;
END $$;

\i schema/undo_transcript.sql

DO $$
DECLARE
  v_doc_cnt integer;
  v_cat_cnt integer;
  v_tomb_cnt integer;
  v_vid text;
  v_tid uuid;
BEGIN
  SELECT count(*) INTO v_doc_cnt FROM public.documents WHERE category = 'city-of-orange.council.transcript';
  SELECT count(*) INTO v_cat_cnt FROM public.document_categories WHERE slug = 'city-of-orange.council.transcript';
  SELECT count(*) INTO v_tomb_cnt FROM public.document_tombstones WHERE category = 'city-of-orange.council.transcript';
  SELECT video_url, transcript_vault_id INTO v_vid, v_tid FROM public.mtg_meetings WHERE id = 99001;
  IF v_doc_cnt <> 0 OR v_cat_cnt <> 0 OR v_tomb_cnt <> 0 OR v_vid IS DISTINCT FROM 'https://example.invalid/old-video' OR v_tid IS NOT NULL THEN
    RAISE EXCEPTION 'UNDO_INCOMPLETE: docs=% cats=% tombs=% vid=% tid=%', v_doc_cnt, v_cat_cnt, v_tomb_cnt, v_vid, v_tid;
  END IF;
END $$;

\i schema/load_transcript_stage.sql
COPY _lt_raw_json (payload) FROM STDIN WITH (FORMAT csv, QUOTE E'\x01', DELIMITER E'\x02');
{"segments":[{"start":2,"end":6,"text":"Planning commission called to order."}]}
\.
\set meeting_id 99002
\set source_url 'https://example.invalid/watch?v=commission1'
\set dry_run 0
\i schema/load_transcript.sql

DO $$
DECLARE
  v_title text;
BEGIN
  SELECT d.title INTO v_title
    FROM public.mtg_meetings m
    JOIN public.documents d ON d.id = m.transcript_vault_id
   WHERE m.id = 99002;
  IF v_title <> 'Example City Planning Commission — Transcript — April 8th, 2026' THEN
    RAISE EXCEPTION 'COMMISSION_TITLE_MISMATCH: got %', v_title;
  END IF;
END $$;

\i schema/undo_transcript.sql

\i schema/load_transcript_stage.sql
COPY _lt_raw_json (payload) FROM STDIN WITH (FORMAT csv, QUOTE E'\x01', DELIMITER E'\x02');
{"segments":[{"start":2,"end":6,"text":"Garden Grove council called to order."}]}
\.
\set meeting_id 99004
\set source_url 'https://example.invalid/watch?v=gg1'
\set dry_run 0
\i schema/load_transcript.sql

DO $$
DECLARE
  v_title text;
BEGIN
  SELECT d.title INTO v_title
    FROM public.mtg_meetings m
    JOIN public.documents d ON d.id = m.transcript_vault_id
   WHERE m.id = 99004;
  IF v_title <> 'Garden Grove Council — Transcript — April 9th, 2026' THEN
    RAISE EXCEPTION 'GARDENGROVE_TITLE_MISMATCH: got %', v_title;
  END IF;
END $$;

\i schema/undo_transcript.sql

INSERT INTO public.document_categories (slug, jurisdiction, body, doc_type, description, created_at)
VALUES ('city-of-orange.council.transcript', 'city-of-orange', 'council', 'transcript', 'City of Orange City Council meeting transcript', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.documents (id, tenant_id, title, source, page_count, format, category, created_at, metadata, content_hash, meeting_date, content_revision, minutes_rule_version, doc_tsv)
VALUES (
  '00000000-0000-0000-0000-000000009903',
  '00000000-0000-0000-0000-000000000009',
  'City of Orange Council — Transcript — April 14th, 2026',
  'https://example.invalid/foreign',
  1, 'txt', 'city-of-orange.council.transcript', now(),
  '{"date":"2026-04-14"}',
  repeat('a', 64), '2026-04-14', 1, 0, to_tsvector('english', 'foreign')
);

UPDATE public.mtg_meetings SET transcript_vault_id = '00000000-0000-0000-0000-000000009903' WHERE id = 99003;

DO $$
BEGIN
  RAISE NOTICE 'load_transcript.sql: all assertions passed';
END $$;
