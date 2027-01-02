\set ON_ERROR_STOP on

BEGIN;

SELECT set_config('lt.meeting_id', :'meeting_id', true);

DO $undo_transcript$
DECLARE
  v_meeting_id integer := NULLIF(current_setting('lt.meeting_id'), '')::integer;
  v_doc_id uuid;
  v_cat text;
  v_meta jsonb;
  v_prev_url text;
BEGIN
  IF v_meeting_id IS NULL THEN
    RAISE EXCEPTION 'UNDO_TRANSCRIPT_INVALID: meeting_id is required';
  END IF;

  SELECT m.transcript_vault_id, d.category, d.metadata
    INTO v_doc_id, v_cat, v_meta
    FROM public.mtg_meetings m
    LEFT JOIN public.documents d ON d.id = m.transcript_vault_id
   WHERE m.id = v_meeting_id
   FOR UPDATE OF m;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNDO_TRANSCRIPT_NOT_FOUND: meeting_id=% does not exist', v_meeting_id;
  END IF;

  IF v_doc_id IS NULL THEN
    RAISE EXCEPTION 'UNDO_TRANSCRIPT_EMPTY: meeting_id=% has no transcript_vault_id', v_meeting_id;
  END IF;

  IF COALESCE(v_meta->>'loadedBy', '') <> 'load-transcript' THEN
    RAISE EXCEPTION 'UNDO_TRANSCRIPT_REFUSED: doc_id=% was not written by load-transcript', v_doc_id;
  END IF;

  v_prev_url := v_meta->>'previousVideoUrl';

  UPDATE public.mtg_meetings
     SET transcript_vault_id = NULL,
         video_url = NULLIF(v_prev_url, '')
   WHERE id = v_meeting_id
     AND transcript_vault_id = v_doc_id;

  DELETE FROM public.documents WHERE id = v_doc_id;
  DELETE FROM public.document_tombstones WHERE id = v_doc_id;

  IF v_cat IS NOT NULL THEN
    DELETE FROM public.document_categories c
     WHERE c.slug = v_cat
       AND NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.category = c.slug)
       AND NOT EXISTS (SELECT 1 FROM public.document_category_links l WHERE l.category = c.slug);
  END IF;

  RAISE NOTICE 'UNDO_TRANSCRIPT_OK meeting_id=% removed_doc_id=%', v_meeting_id, v_doc_id;
END
$undo_transcript$;

COMMIT;
