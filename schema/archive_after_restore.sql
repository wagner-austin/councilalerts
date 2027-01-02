\set ON_ERROR_STOP on

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'archive_reader') THEN
        CREATE ROLE archive_reader NOLOGIN;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO archive_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO archive_reader;
ALTER ROLE archive_reader SET default_transaction_read_only = on;

CREATE EXTENSION IF NOT EXISTS rum;
CREATE INDEX IF NOT EXISTS idx_document_pages_rum ON public.document_pages USING rum (content_tsv rum_tsvector_ops);
DROP INDEX IF EXISTS public.idx_document_pages_tsv;

VACUUM (FREEZE, ANALYZE) public.documents;
VACUUM (FREEZE, ANALYZE) public.document_pages;
VACUUM (FREEZE, ANALYZE) public.document_category_links;
VACUUM (FREEZE, ANALYZE) public.document_minutes_checks;
VACUUM (FREEZE, ANALYZE) public.document_tombstones;
VACUUM (FREEZE, ANALYZE) public.document_categories;
VACUUM (FREEZE, ANALYZE) public.mtg_bodies;
VACUUM (FREEZE, ANALYZE) public.mtg_meetings;
VACUUM (FREEZE, ANALYZE) public.mtg_meeting_agenda_docs;
VACUUM (FREEZE, ANALYZE) public.mtg_scheduled_links;
VACUUM (FREEZE, ANALYZE) public.mtg_agenda_items;
VACUUM (FREEZE, ANALYZE) public.mtg_attachments;
VACUUM (FREEZE, ANALYZE) public.export_counts;

VACUUM (FREEZE, INDEX_CLEANUP OFF)
    public.documents,
    public.document_pages,
    public.document_category_links,
    public.document_minutes_checks,
    public.document_tombstones,
    public.document_categories,
    public.mtg_bodies,
    public.mtg_meetings,
    public.mtg_meeting_agenda_docs,
    public.mtg_scheduled_links,
    public.mtg_agenda_items,
    public.mtg_attachments,
    public.export_counts;
