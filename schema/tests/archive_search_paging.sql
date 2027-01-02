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

  -- Broad branch (>= 5,000 doc_tsv matches):
  -- 65 newest meetings x 6 same-page matching docs = 390 docs,
  -- plus 20 cross-page-only docs on the newest 10 meetings (must be excluded).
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

  -- 4,700 older cross-page docs push doc_tsv matches to 5,110 >= c_broad_threshold (5,000).
  INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
  SELECT gen_random_uuid(), v_tenant, 'OldCross-' || g, 'https://example.com/old/' || g, 1, 'pdf',
         'irvine.council.attachment', md5('old-' || g), DATE '2020-01-02',
         strip(to_tsvector('english', 'rent') || to_tsvector('english', 'control'))
    FROM generate_series(1, 4700) g;

  -- Narrow branch (< 5,000): 2 meetings x 5 same-page docs + 1 non-adjacent + 1 cross-page.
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

  -- Same-page non-adjacent doc: matches 'zoning' & 'umbrella' but NOT 'zoning' <-> 'umbrella'.
  v_doc_id := gen_random_uuid();
  INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
  VALUES (v_doc_id, v_tenant, 'NarrowNonAdjacent', 'https://example.com/nna', 1, 'pdf',
          'irvine.council.attachment', md5(v_doc_id::text), DATE '2026-06-03',
          strip(to_tsvector('english', 'umbrella policy for zoning')));
  INSERT INTO document_pages (id, document_id, tenant_id, page_number, content)
  VALUES (gen_random_uuid(), v_doc_id, v_tenant, 1, 'umbrella policy for zoning');

  -- Cross-page doc: must be excluded from both hits and matching_documents.
  v_doc_id := gen_random_uuid();
  INSERT INTO documents (id, tenant_id, title, source, page_count, format, category, content_hash, meeting_date, doc_tsv)
  VALUES (v_doc_id, v_tenant, 'NarrowCrossPage', 'https://example.com/ncp', 2, 'pdf',
          'irvine.council.attachment', md5(v_doc_id::text), DATE '2026-06-05',
          strip(to_tsvector('english', 'zoning') || to_tsvector('english', 'umbrella')));
  INSERT INTO document_pages (id, document_id, tenant_id, page_number, content) VALUES
    (gen_random_uuid(), v_doc_id, v_tenant, 1, 'zoning code'),
    (gen_random_uuid(), v_doc_id, v_tenant, 2, 'umbrella insurance');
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
  -- 1. Broad multi-word branch (>= 5,000): pages 1, 2, 3, and last (page 4) at limit=20.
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

  -- 2. Broad quoted phrase branch (<->): same 65 meetings x 6 docs.
  SELECT max(total_groups), max(total_count), max(matching_documents), bool_or(matching_documents_capped)
    INTO v_tg, v_tc, v_md, v_capped
    FROM archive_search('''rent'' <-> ''control''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'date');
  IF v_tg <> 65 OR v_tc <> 390 OR v_md <> 390 OR v_capped IS NOT TRUE THEN
    RAISE EXCEPTION 'BROAD phrase mismatch: tg=% tc=% md=% capped=%', v_tg, v_tc, v_md, v_capped;
  END IF;

  -- 3. Narrow multi-word branch (< 5,000): 2 meetings x 5 docs + 1 non-adjacent loose doc = 11 docs, 3 groups; cross-page excluded.
  SELECT max(total_groups), max(total_count), max(matching_documents), bool_or(matching_documents_capped),
         count(*) FILTER (WHERE title LIKE '%CrossPage%')
    INTO v_tg, v_tc, v_md, v_capped, v_cp_hits
    FROM archive_search('''zoning'' & ''umbrella''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'date');
  IF v_tg <> 3 OR v_tc <> 11 OR v_md <> 11 OR v_capped IS NOT FALSE OR v_cp_hits <> 0 THEN
    RAISE EXCEPTION 'NARROW multi-word mismatch: tg=% tc=% md=% capped=% cp=%', v_tg, v_tc, v_md, v_capped, v_cp_hits;
  END IF;

  -- 4. Narrow quoted phrase branch (<->): excludes both cross-page AND non-adjacent -> 2 meetings x 5 docs = 10 docs.
  SELECT max(total_groups), max(total_count), max(matching_documents), bool_or(matching_documents_capped)
    INTO v_tg, v_tc, v_md, v_capped
    FROM archive_search('''zoning'' <-> ''umbrella''', 20, 0, NULL, NULL, NULL, NULL, v_cats, 'date');
  IF v_tg <> 2 OR v_tc <> 10 OR v_md <> 10 OR v_capped IS NOT FALSE THEN
    RAISE EXCEPTION 'NARROW phrase mismatch: tg=% tc=% md=% capped=%', v_tg, v_tc, v_md, v_capped;
  END IF;

  -- 5. Deep-link fallback: when snippet has no timestamp, fall back to the first page timestamp.
  IF public._compute_deep_link_seconds(
       E'[04:12:38 - 04:16:08]\n\n[04:12:38] Opening.\n[04:15:41] Melinda Liu has staff capable of drafting.',
       '<<Melinda>> <<Liu>> has <<staff>> capable of <<drafting>>'
     ) <> 15158 THEN
    RAISE EXCEPTION 'DEEP_LINK fallback expected 15158 for snippet without timestamp';
  END IF;
  IF public._compute_deep_link_seconds(
       'Agenda item with no timestamps.',
       'Agenda <<item>>'
     ) IS NOT NULL THEN
    RAISE EXCEPTION 'DEEP_LINK expected NULL for untimestamped page';
  END IF;
  IF public._compute_deep_link_seconds(
       E'[04:12:38 - 04:16:08]\n\n[04:12:38] Opening.\n[04:15:41] Melinda Liu has staff.',
       '[04:15:41] <<Melinda>>'
     ) < 15158 THEN
    RAISE EXCEPTION 'DEEP_LINK with snippet timestamp dropped below first page timestamp';
  END IF;

  RAISE NOTICE 'archive_search_paging.sql: all assertions passed';
END $$;
