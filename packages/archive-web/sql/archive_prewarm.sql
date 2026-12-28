\set ON_ERROR_STOP on

-- Startup prewarm for the frozen 2020-2026 Orange County council archive.
--
-- Loads compact hot tables and document-level GIN into shared_buffers ('buffer')
-- and larger page text / GIN / partitioned HNSW indexes into the kernel page
-- cache ('read') so 3 GB shared_buffers stays resident without thrashing while
-- effective_cache_size (9 GB) warms search latency on boot.

CREATE EXTENSION IF NOT EXISTS pg_prewarm;

-- Hot metadata, document-level FTS, and meeting relations into shared_buffers.
SELECT pg_prewarm('public.documents', 'buffer');
SELECT pg_prewarm('public.idx_documents_doc_tsv', 'buffer');
SELECT pg_prewarm('public.idx_documents_public_search_cover', 'buffer');
SELECT pg_prewarm('public.idx_documents_meeting_date', 'buffer');
SELECT pg_prewarm('public.document_categories', 'buffer');
SELECT pg_prewarm('public.document_category_links', 'buffer');
SELECT pg_prewarm('public.document_minutes_checks', 'buffer');
SELECT pg_prewarm('public.document_tombstones', 'buffer');
SELECT pg_prewarm('public.mtg_bodies', 'buffer');
SELECT pg_prewarm('public.mtg_meetings', 'buffer');
SELECT pg_prewarm('public.mtg_meeting_agenda_docs', 'buffer');
SELECT pg_prewarm('public.mtg_scheduled_links', 'buffer');
SELECT pg_prewarm('public.mtg_agenda_items', 'buffer');
SELECT pg_prewarm('public.mtg_attachments', 'buffer');

-- Large page text, page-level FTS GIN, and four HNSW vector index partitions
-- into the OS page cache.
SELECT pg_prewarm('public.document_pages', 'read');
SELECT pg_prewarm('public.idx_document_pages_tsv', 'read');
SELECT pg_prewarm('public.document_page_chunks_p0_embedding', 'read');
SELECT pg_prewarm('public.document_page_chunks_p1_embedding', 'read');
SELECT pg_prewarm('public.document_page_chunks_p2_embedding', 'read');
SELECT pg_prewarm('public.document_page_chunks_p3_embedding', 'read');
