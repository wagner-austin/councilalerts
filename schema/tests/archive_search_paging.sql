\set ON_ERROR_STOP on

DO $$
DECLARE
  v_tenant uuid := '00000000-0000-0000-00ca-000000000001';
  v_body_id int;
  v_mtg_id int;
  v_item_id int;
  v_doc_id uuid;
  m int;
  d int;
  v_dt date;
BEGIN
  INSERT INTO document_categories (slug, jurisdiction, body, doc_type, description)
  VALUES ('irvine.council.attachment', 'irvine', 'council', 'attachment', 'Irvine Council Attachment')
  ON CONFLICT DO NOTHING;

  INSERT INTO mtg_bodies (tenant_id, jurisdiction, slug, name, body_type, platform)
  VALUES (v_tenant, 'irvine', 'council', 'Irvine City Council', 'city_council', 'granicus')
  RETURNING id INTO v_body_id;

  FOR m IN 1..65 LOOP
    v_dt := DATE '2026-12-20' - (m - 1);
    INSERT INTO mtg_meetings (body_id, date, meeting_type, name, agenda_status, is_primary)
    VALUES (v_body_id, v_dt, 'regular', 'Meeting #' || m, 'parsed', true)
    RETURNING id INTO v_mtg_id;

    INSERT INTO mtg_agenda_items (meeting_id, position, number, title)
    VALUES (v_mtg_id, 1, '1.1', 'Item 1')
    RETURNING id INTO v_item_id;

    FOR d IN 1..6 LOOP
      v_doc_id := gen_random_uuid();
      INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
      VALUES (v_doc_id, v_tenant, 'M' || m || '-Doc' || d, 'https://example.com/' || m || '/' || d, 1, 'pdf',
              'irvine.council.attachment', md5(v_doc_id::text), v_dt,
              strip(to_tsvector('english', 'proposed rent control ordinance')));
      INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
      VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1, 'proposed rent control ordinance discussion');
      INSERT INTO mtg_attachments (agenda_item_id, title, attachment_type, url, vault_doc_id)
      VALUES (v_item_id, 'Att ' || d, 'staff_report', 'https://example.com/' || m || '/' || d, v_doc_id);
    END LOOP;

    IF m <= 10 THEN
      FOR d IN 1..2 LOOP
        v_doc_id := gen_random_uuid();
        INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
        VALUES (v_doc_id, v_tenant, 'M' || m || '-CrossPage' || d, 'https://example.com/cp/' || m || '/' || d, 2, 'pdf',
                'irvine.council.attachment', md5(v_doc_id::text), v_dt,
                strip(to_tsvector('english', 'rent payment') || to_tsvector('english', 'flood control')));
        INSERT INTO document_pages (id, document_id, tenant_id, page_number, content) VALUES
          (gen_random_uuid(), v_doc_id, v_tenant, 1, 'monthly rent payment'),
          (gen_random_uuid(), v_doc_id, v_tenant, 2, 'flood control district');
        INSERT INTO mtg_attachments (agenda_item_id, title, attachment_type, url, vault_doc_id)
        VALUES (v_item_id, 'Cross ' || d, 'staff_report', 'https://example.com/cp/' || m || '/' || d, v_doc_id);
      END LOOP;
    END IF;
  END LOOP;

  INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
  SELECT gen_random_uuid(), v_tenant, 'OldCross-' || g, 'https://example.com/old/' || g, 1, 'pdf',
         'irvine.council.attachment', md5('old-' || g), DATE '2020-01-02',
         strip(to_tsvector('english', 'rent') || to_tsvector('english', 'control'))
    FROM generate_series(1, 4700) g;

  FOR m IN 1..2 LOOP
    v_dt := DATE '2026-06-01' - (m - 1);
    INSERT INTO mtg_meetings (body_id, date, meeting_type, name, agenda_status, is_primary)
    VALUES (v_body_id, v_dt, 'special', 'Narrow #' || m, 'parsed', false)
    RETURNING id INTO v_mtg_id;
    INSERT INTO mtg_agenda_items (meeting_id, position, number, title)
    VALUES (v_mtg_id, 1, '2.1', 'Narrow Item') RETURNING id INTO v_item_id;
    FOR d IN 1..5 LOOP
      v_doc_id := gen_random_uuid();
      INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
      VALUES (v_doc_id, v_tenant, 'N' || m || '-Doc' || d, 'https://example.com/n/' || m || '/' || d, 1, 'pdf',
              'irvine.council.attachment', md5(v_doc_id::text), v_dt,
              strip(to_tsvector('english', 'zoning umbrella policy')));
      INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
      VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1, 'zoning umbrella policy');
      INSERT INTO mtg_attachments (agenda_item_id, title, attachment_type, url, vault_doc_id)
      VALUES (v_item_id, 'N' || d, 'staff_report', 'https://example.com/n/' || m || '/' || d, v_doc_id);
    END LOOP;
  END LOOP;

  v_doc_id := gen_random_uuid();
  INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
  VALUES (v_doc_id, v_tenant, 'NarrowNonAdjacent', 'https://example.com/nna', 1, 'pdf',
          'irvine.council.attachment', md5(v_doc_id::text), DATE '2026-06-03',
          strip(to_tsvector('english', 'umbrella policy for zoning')));
  INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
  VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1, 'umbrella policy for zoning');

  v_doc_id := gen_random_uuid();
  INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
  VALUES (v_doc_id, v_tenant, 'NarrowCrossPage', 'https://example.com/ncp', 2, 'pdf',
          'irvine.council.attachment', md5(v_doc_id::text), DATE '2026-06-05',
          strip(to_tsvector('english', 'zoning') || to_tsvector('english', 'umbrella')));
  INSERT INTO document_pages (id, document_id, tenant_id, page_number, content) VALUES
    (gen_random_uuid(), v_doc_id, v_tenant, 1, 'zoning code'),
    (gen_random_uuid(), v_doc_id, v_tenant, 2, 'umbrella insurance');

  FOR d IN 1..350 LOOP
    v_doc_id := gen_random_uuid();
    INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
    VALUES (v_doc_id, v_tenant, 'NewerPickleball-' || d, 'https://example.com/pb/new/' || d, 1, 'pdf',
            'irvine.council.attachment', md5(v_doc_id::text), DATE '2026-11-01' - (d % 60),
            strip(to_tsvector('english', 'general park maintenance notes mentioning pickleball once')));
    INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
    VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1, 'general park maintenance notes mentioning pickleball once');
  END LOOP;

  FOR d IN 1..2 LOOP
    v_doc_id := gen_random_uuid();
    INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
    VALUES (v_doc_id, v_tenant, 'OlderDensePickleball-' || d, 'https://example.com/pb/old/' || d, 1, 'pdf',
            'irvine.council.attachment', md5(v_doc_id::text), DATE '2020-03-10' + d,
            strip(to_tsvector('english', 'pickleball court pickleball ordinance pickleball noise pickleball hours')));
    INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
    VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1,
            'pickleball court pickleball ordinance pickleball noise pickleball hours pickleball lighting pickleball master plan');
  END LOOP;

  FOR d IN 1..30 LOOP
    v_doc_id := gen_random_uuid();
    INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
    VALUES (v_doc_id, v_tenant, 'StrExact-' || d, 'https://example.com/str/exact/' || d, 1, 'pdf',
            'irvine.council.attachment', md5(v_doc_id::text), DATE '2024-05-01' + d,
            strip(to_tsvector('english', 'short term rental permit')));
    INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
    VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1, 'short term rental permit rules');
  END LOOP;

  FOR d IN 1..40 LOOP
    v_doc_id := gen_random_uuid();
    INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
    VALUES (v_doc_id, v_tenant, 'StrScattered-' || d, 'https://example.com/str/scat/' || d, 2, 'pdf',
            'irvine.council.attachment', md5(v_doc_id::text), DATE '2026-08-01',
            strip(to_tsvector('english', 'short notice') || to_tsvector('english', 'rental agreement term')));
    INSERT INTO document_pages (id, document_id, tenant_id, page_number, content) VALUES
      (gen_random_uuid(), v_doc_id, v_tenant, 1, 'short notice regarding council term'),
      (gen_random_uuid(), v_doc_id, v_tenant, 2, 'annual rental fee schedule');
  END LOOP;

  FOR d IN 1..520 LOOP
    v_doc_id := gen_random_uuid();
    INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
    VALUES (v_doc_id, v_tenant, 'HousingCap-' || d, 'https://example.com/he/' || d, 1, 'pdf',
            'irvine.council.attachment', md5(v_doc_id::text), DATE '2021-01-01' + (d % 365),
            strip(to_tsvector('english', 'housing element update')));
    INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
    VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1, 'housing element update report');
  END LOOP;
END $$;

ANALYZE documents, document_pages, mtg_meetings, mtg_attachments, mtg_agenda_items;

DO $$
DECLARE
  v_cats text[] := ARRAY['irvine.council.attachment'];
  v_off int;
  v_seen_mtgs int[] := ARRAY[]::int[];
  v_page_mtgs int[];
  v_prev_max_dt date;
  v_page_max_dt date;
  v_page_min_dt date;
  v_tg bigint; v_tc bigint; v_md bigint; v_capped bool;
  v_min_gmc bigint; v_max_gmc bigint; v_cp_hits int;
  v_has_next bool;
BEGIN
  FOR v_off IN SELECT unnest(ARRAY[0, 20, 40, 60]) LOOP
    SELECT array_agg(DISTINCT home_meeting_id),
           max(meeting_date), min(meeting_date),
           max(total_groups), max(total_count), max(matching_documents),
           bool_or(matching_documents_capped),
           min(group_match_count), max(group_match_count),
           count(*) FILTER (WHERE title LIKE '%CrossPage%' OR title LIKE 'OldCross%')
      INTO v_page_mtgs, v_page_max_dt, v_page_min_dt, v_tg, v_tc, v_md, v_capped, v_min_gmc, v_max_gmc, v_cp_hits
      FROM archive_search('''rent'' & ''control''', 20, v_off, NULL, NULL, NULL, NULL, v_cats, 'date');

    v_has_next := (v_off + 20) < v_tg;
    IF v_tg <> 65 OR v_tc <> 390 OR v_md <> 390 OR v_capped IS NOT TRUE THEN
      RAISE EXCEPTION 'BROAD totals mismatch at offset %: tg=% tc=% md=% capped=%', v_off, v_tg, v_tc, v_md, v_capped;
    END IF;
    IF v_min_gmc <> 6 OR v_max_gmc <> 6 OR v_cp_hits <> 0 THEN
      RAISE EXCEPTION 'BROAD group/cross-page invariant failed at offset %: gmc=%..% cp=%', v_off, v_min_gmc, v_max_gmc, v_cp_hits;
    END IF;
    IF (v_off < 60 AND cardinality(v_page_mtgs) <> 20) OR (v_off = 60 AND cardinality(v_page_mtgs) <> 5) THEN
      RAISE EXCEPTION 'BROAD page size mismatch at offset %: got %', v_off, cardinality(v_page_mtgs);
    END IF;
    IF (v_off < 60 AND NOT v_has_next) OR (v_off = 60 AND v_has_next) THEN
      RAISE EXCEPTION 'BROAD Next logic failed at offset %: next=%', v_off, v_has_next;
    END IF;
    IF v_prev_max_dt IS NOT NULL AND v_page_max_dt >= v_prev_max_dt THEN
      RAISE EXCEPTION 'BROAD date ordering violated across pages at offset %: % >= %', v_off, v_page_max_dt, v_prev_max_dt;
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_page_mtgs) x WHERE x = ANY(v_seen_mtgs)) THEN
      RAISE EXCEPTION 'BROAD duplicate meeting across pages at offset %', v_off;
    END IF;
    v_prev_max_dt := v_page_min_dt;
    v_seen_mtgs := v_seen_mtgs || v_page_mtgs;
  END LOOP;

  IF cardinality(v_seen_mtgs) <> 65 THEN
    RAISE EXCEPTION 'BROAD missing meetings: expected 65, saw %', cardinality(v_seen_mtgs);
  END IF;

  SELECT max(total_groups), max(total_count), max(matching_documents), bool_or(matching_documents_capped)
    INTO v_tg, v_tc, v_md, v_capped
    FROM archive_search('''rent'' <-> ''control''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'date');
  IF v_tg <> 65 OR v_tc <> 390 OR v_md <> 390 OR v_capped IS NOT TRUE THEN
    RAISE EXCEPTION 'BROAD phrase mismatch: tg=% tc=% md=% capped=%', v_tg, v_tc, v_md, v_capped;
  END IF;

  SELECT max(total_groups), max(total_count), max(matching_documents), bool_or(matching_documents_capped),
         count(*) FILTER (WHERE title LIKE '%CrossPage%')
    INTO v_tg, v_tc, v_md, v_capped, v_cp_hits
    FROM archive_search('''zoning'' & ''umbrella''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'date');
  IF v_tg <> 3 OR v_tc <> 11 OR v_md <> 11 OR v_capped IS NOT FALSE OR v_cp_hits <> 0 THEN
    RAISE EXCEPTION 'NARROW multi-word mismatch: tg=% tc=% md=% capped=% cp=%', v_tg, v_tc, v_md, v_capped, v_cp_hits;
  END IF;

  SELECT max(total_groups), max(total_count), max(matching_documents), bool_or(matching_documents_capped)
    INTO v_tg, v_tc, v_md, v_capped
    FROM archive_search('''zoning'' <-> ''umbrella''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'date');
  IF v_tg <> 2 OR v_tc <> 10 OR v_md <> 10 OR v_capped IS NOT FALSE THEN
    RAISE EXCEPTION 'NARROW phrase mismatch: tg=% tc=% md=% capped=%', v_tg, v_tc, v_md, v_capped;
  END IF;

  SELECT max(total_groups), max(total_count), max(matching_documents), bool_or(matching_documents_capped)
    INTO v_tg, v_tc, v_md, v_capped
    FROM archive_search('''rent'' <-> ''control''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'relevance');
  IF v_tg <> 65 OR v_tc <> 390 OR v_md <> 390 OR v_capped IS NOT FALSE THEN
    RAISE EXCEPTION 'RELEVANCE broad phrase mismatch: tg=% tc=% md=% capped=%', v_tg, v_tc, v_md, v_capped;
  END IF;

  SELECT max(matching_documents), bool_or(matching_documents_capped),
         count(*) FILTER (WHERE title LIKE 'OlderDensePickleball-%')
    INTO v_md, v_capped, v_cp_hits
    FROM archive_search('''pickleball''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'relevance');
  IF v_md <> 352 OR v_capped IS NOT FALSE OR v_cp_hits <> 2 THEN
    RAISE EXCEPTION 'RELEVANCE multi-year pickleball mismatch: md=% capped=% old_top=%', v_md, v_capped, v_cp_hits;
  END IF;

  SELECT max(matching_documents), bool_or(matching_documents_capped),
         count(*) FILTER (WHERE title LIKE 'StrScattered-%')
    INTO v_md, v_capped, v_cp_hits
    FROM archive_search('''short'' <-> ''term'' <-> ''rental''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'relevance');
  IF v_md <> 30 OR v_capped IS NOT FALSE OR v_cp_hits <> 0 THEN
    RAISE EXCEPTION 'RELEVANCE short-term-rental phrase mismatch: md=% capped=% scattered=%', v_md, v_capped, v_cp_hits;
  END IF;

  SELECT max(matching_documents), bool_or(matching_documents_capped)
    INTO v_md, v_capped
    FROM archive_search('''housing'' <-> ''element''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'relevance');
  IF v_md <> 500 OR v_capped IS NOT TRUE THEN
    RAISE EXCEPTION 'RELEVANCE capped phrase mismatch: md=% capped=%', v_md, v_capped;
  END IF;

  SELECT max(matching_documents), bool_or(matching_documents_capped),
         count(*) FILTER (WHERE title LIKE 'StrScattered-%')
    INTO v_md, v_capped, v_cp_hits
    FROM archive_search('''short'' <-> ''term'' <-> ''rental''', 20, 0, NULL, NULL, ARRAY['irvine'], NULL, v_cats, 'relevance');
  IF v_md <> 30 OR v_capped IS NOT FALSE OR v_cp_hits <> 0 THEN
    RAISE EXCEPTION 'FILTERED RELEVANCE phrase mismatch: md=% capped=% scattered=%', v_md, v_capped, v_cp_hits;
  END IF;

  SELECT max(matching_documents), bool_or(matching_documents_capped)
    INTO v_md, v_capped
    FROM archive_search('''housing'' <-> ''element''', 20, 0, NULL, NULL, ARRAY['irvine'], NULL, v_cats, 'relevance');
  IF v_md <> 300 OR v_capped IS NOT TRUE THEN
    RAISE EXCEPTION 'FILTERED RELEVANCE broad phrase mismatch: md=% capped=%', v_md, v_capped;
  END IF;

  DECLARE
    v_page text := E'[04:12:38 - 04:16:08]\n\n[04:12:38] First line alpha.\n[04:14:00] Middle line beta gamma.\n[04:15:41] Melinda Liu has staff capable of drafting.';
    v_sec int;
  BEGIN
    v_sec := public._compute_deep_link_seconds(v_page, 'First line <<alpha>>.');
    IF v_sec IS DISTINCT FROM 15223 THEN
      RAISE EXCEPTION 'DEEP_LINK first-line expected 15223, got %', v_sec;
    END IF;
    v_sec := public._compute_deep_link_seconds(v_page, 'Middle line <<beta>> gamma.');
    IF v_sec IS DISTINCT FROM 15309 THEN
      RAISE EXCEPTION 'DEEP_LINK middle-line expected 15309, got %', v_sec;
    END IF;
    v_sec := public._compute_deep_link_seconds(v_page, '<<Melinda>> <<Liu>> has <<staff>> capable of <<drafting>>.');
    IF v_sec IS DISTINCT FROM 15341 THEN
      RAISE EXCEPTION 'DEEP_LINK last-line expected 15341, got %', v_sec;
    END IF;
    v_sec := public._compute_deep_link_seconds(v_page, 'nonexistent <<phrase>>');
    IF v_sec IS DISTINCT FROM 15158 THEN
      RAISE EXCEPTION 'DEEP_LINK missing-excerpt expected 15158, got %', v_sec;
    END IF;
    v_sec := public._compute_deep_link_seconds('Agenda item with no timestamps.', 'Agenda <<item>>');
    IF v_sec IS NOT NULL THEN
      RAISE EXCEPTION 'DEEP_LINK untimestamped expected NULL, got %', v_sec;
    END IF;
    v_sec := public._compute_deep_link_seconds(v_page, E'Middle line <<beta>> gamma.\n[04:15:41] Melinda');
    IF v_sec IS DISTINCT FROM 15309 THEN
      RAISE EXCEPTION 'DEEP_LINK snippet-with-mark expected 15309, got %', v_sec;
    END IF;
  END;

  RAISE NOTICE 'archive_search_paging.sql: all assertions passed';
END $$;
