CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS rum;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'archive_reader') THEN
        CREATE ROLE archive_reader NOLOGIN;
    END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.canonicalize_meeting_url(url text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT regexp_replace(url, '[?&](view_id|doc_id)=[^&]*', '', 'g')
$$;

CREATE OR REPLACE FUNCTION public.doc_dedup_group_key(p_tenant_id uuid, p_source text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE
    WHEN p_source IS NULL OR p_source = '' THEN NULL
    WHEN p_source LIKE '%/MetaViewer.php%'
         AND substring(p_source FROM 'meta_id=([0-9]+)') IS NOT NULL
      THEN p_tenant_id::text
           || '|meta|' || coalesce(substring(p_source FROM 'https?://([^/]+)/'), '')
           || '|' || substring(p_source FROM 'meta_id=([0-9]+)')
    ELSE p_tenant_id::text || '|src|' || p_source
  END;
$$;

CREATE TABLE public.document_categories (
    slug text NOT NULL,
    jurisdiction text NOT NULL,
    body text NOT NULL,
    doc_type text NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id uuid,
    CONSTRAINT document_categories_segments_lowercase CHECK ((slug ~ '^[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$'::text)),
    CONSTRAINT document_categories_slug_format CHECK ((slug = ((((jurisdiction || '.'::text) || body) || '.'::text) || doc_type)))
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE TABLE public.document_category_links (
    document_id uuid NOT NULL,
    category text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE TABLE public.document_minutes_checks (
    document_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    meeting_date date NOT NULL,
    content_revision bigint NOT NULL,
    content_hash text NOT NULL,
    page_count integer NOT NULL,
    rule_version integer NOT NULL,
    reason text NOT NULL,
    found_dates date[] NOT NULL,
    first_page integer,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    corroboration_proofs text[] DEFAULT '{}'::text[] NOT NULL,
    corroboration_input_hash text,
    recorded_sittings text[],
    recorded_call_time text,
    CONSTRAINT document_minutes_checks_check CHECK ((((reason = 'verified'::text) AND (first_page IS NOT NULL) AND (first_page > 0)) OR ((reason <> 'verified'::text) AND (first_page IS NULL)))),
    CONSTRAINT document_minutes_checks_corroboration_proofs_check CHECK (((corroboration_proofs <@ ARRAY['approves-prior-minutes'::text, 'demands-period-after-printed-date'::text, 'call-times-match-meeting'::text, 'agenda-items-match-meeting'::text]) AND ((corroboration_input_hash IS NULL) OR (corroboration_input_hash ~ '^[0-9a-f]{64}$'::text)) AND ((cardinality(corroboration_proofs) = 0) OR ((reason = 'verified'::text) AND (corroboration_input_hash IS NOT NULL))))),
    CONSTRAINT document_minutes_checks_reason_check CHECK ((reason = ANY (ARRAY['verified'::text, 'incomplete-pages'::text, 'placeholder'::text, 'website-not-document'::text, 'unofficial-summary'::text, 'procedural-notice'::text, 'agenda-without-minutes'::text, 'different-meeting-date'::text, 'content-review-required'::text]))),
    CONSTRAINT document_minutes_checks_recorded_call_time_valid CHECK (((recorded_call_time IS NULL) OR (recorded_call_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text))),
    CONSTRAINT document_minutes_checks_recorded_sittings_valid CHECK (((recorded_sittings IS NULL) OR (recorded_sittings <@ ARRAY['adjourned'::text, 'closed-session'::text, 'regular'::text, 'special'::text, 'study-session'::text]))),
    CONSTRAINT document_minutes_checks_rule_version_check CHECK ((rule_version > 0))
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE TABLE public.document_pages (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    document_id uuid NOT NULL,
    page_number integer NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('english'::regconfig, content)) STORED,
    tenant_id uuid NOT NULL,
    ocr_quality double precision,
    CONSTRAINT document_pages_ocr_quality_range CHECK (((ocr_quality IS NULL) OR ((ocr_quality >= (0.0)::double precision) AND (ocr_quality <= (1.0)::double precision))))
)
WITH (toast_tuple_target='128', vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE TABLE public.document_tombstones (
    id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    title text NOT NULL,
    source text NOT NULL,
    category text NOT NULL,
    format text NOT NULL,
    page_count integer NOT NULL,
    content_hash text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    meeting_date date,
    canonical_id uuid,
    reason text DEFAULT ''::text NOT NULL,
    deleted_at timestamp with time zone DEFAULT now() NOT NULL,
    refuses_successor boolean DEFAULT false NOT NULL,
    holds_source boolean DEFAULT false NOT NULL,
    CONSTRAINT document_tombstones_holds_source_names_canonical CHECK (((NOT holds_source) OR ((canonical_id IS NOT NULL) AND (NOT refuses_successor))))
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE TABLE public.documents (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    title text NOT NULL,
    source text DEFAULT ''::text NOT NULL,
    page_count integer DEFAULT 0 NOT NULL,
    format text DEFAULT 'pdf'::text NOT NULL,
    category text DEFAULT 'general'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    content_hash character(64) NOT NULL,
    meeting_date date,
    source_page_first integer,
    source_page_last integer,
    content_revision bigint DEFAULT 0 NOT NULL,
    minutes_rule_version integer DEFAULT 0 NOT NULL,
    file_sha256 text,
    file_byte_length bigint,
    file_media_type text,
    CONSTRAINT documents_file_identity_check CHECK ((((file_sha256 IS NULL) = (file_byte_length IS NULL)) AND ((file_sha256 IS NULL) = (file_media_type IS NULL)) AND ((file_sha256 IS NULL) OR ((file_sha256 ~ '^[0-9a-f]{64}$'::text) AND (file_byte_length >= 0) AND (file_media_type ~ '^[a-z0-9][a-z0-9.+-]*/[a-z0-9][a-z0-9.+-]*$'::text))))),
    CONSTRAINT documents_minutes_agenda_require_meeting_date CHECK (((meeting_date IS NOT NULL) OR ((category !~~ '%.minutes'::text) AND (category !~~ '%.agenda'::text)))),
    CONSTRAINT documents_minutes_rule_version_check CHECK ((minutes_rule_version >= 0)),
    CONSTRAINT documents_source_page_span_check CHECK ((((source_page_first IS NULL) = (source_page_last IS NULL)) AND ((source_page_first IS NULL) OR ((source_page_first >= 1) AND (source_page_last >= source_page_first))))),
    CONSTRAINT documents_source_required_after_fallback CHECK (((source <> ''::text) OR (created_at < '2026-08-06'::date))),
    doc_tsv tsvector DEFAULT ''::tsvector NOT NULL
)
WITH (vacuum_truncate='false', autovacuum_vacuum_scale_factor='0.05', autovacuum_vacuum_insert_scale_factor='0.05', toast.vacuum_truncate='false');

CREATE TABLE public.mtg_agenda_items (
    id integer NOT NULL,
    meeting_id integer NOT NULL,
    number text NOT NULL,
    title text NOT NULL,
    section text,
    action text,
    description text,
    search_tsv tsvector DEFAULT ''::tsvector NOT NULL,
    "position" integer NOT NULL,
    CONSTRAINT mtg_agenda_items_position_not_negative CHECK (("position" >= 0))
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE SEQUENCE public.mtg_agenda_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mtg_agenda_items_id_seq OWNED BY public.mtg_agenda_items.id;

CREATE TABLE public.mtg_attachments (
    id integer NOT NULL,
    agenda_item_id integer NOT NULL,
    url text NOT NULL,
    title text NOT NULL,
    attachment_type text NOT NULL,
    content text,
    search_tsv tsvector DEFAULT ''::tsvector NOT NULL,
    vault_doc_id uuid,
    extract_disposition text,
    recovery_url text,
    page_first integer,
    page_last integer,
    canonical_url text GENERATED ALWAYS AS (public.canonicalize_meeting_url(url)) STORED,
    written_by text,
    CONSTRAINT mtg_attachments_attachment_type_vocabulary CHECK ((attachment_type = ANY (ARRAY['staff_report'::text, 'resolution'::text, 'correspondence'::text, 'presentation'::text, 'spreadsheet'::text, 'document'::text, 'image'::text, 'audio'::text, 'video'::text, 'other'::text]))),
    CONSTRAINT mtg_attachments_extract_disposition_check CHECK (((extract_disposition IS NULL) OR (extract_disposition = ANY (ARRAY['ineligible_type'::text, 'ineligible_url'::text, 'withdrawn_at_source'::text])))),
    CONSTRAINT mtg_attachments_page_span_check CHECK ((((page_first IS NULL) = (page_last IS NULL)) AND ((page_first IS NULL) OR ((page_first >= 1) AND (page_last >= page_first))))),
    CONSTRAINT mtg_attachments_recovery_excludes_disposition CHECK (((recovery_url IS NULL) OR (extract_disposition IS NULL))),
    CONSTRAINT mtg_attachments_recovery_url_absolute CHECK (((recovery_url IS NULL) OR ((recovery_url ~ '^https?://'::text) AND (recovery_url <> url)))),
    CONSTRAINT mtg_attachments_url_not_blank CHECK (((url IS NULL) OR (url ~ '[^[:space:]]'::text))),
    CONSTRAINT mtg_attachments_written_by_slug CHECK (((written_by IS NULL) OR (written_by ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)))
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE SEQUENCE public.mtg_attachments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mtg_attachments_id_seq OWNED BY public.mtg_attachments.id;

CREATE TABLE public.mtg_bodies (
    id integer NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    view_id integer,
    body_type text NOT NULL,
    platform text NOT NULL,
    jurisdiction text NOT NULL,
    items_source text,
    dissolved_on date,
    CONSTRAINT mtg_bodies_platform_known CHECK ((platform = ANY (ARRAY['granicus'::text, 'provox-icompass'::text, 'onbase'::text, 'legistar'::text, 'civicplus'::text, 'simbli'::text, 'irvine-drupal'::text, 'streamline'::text, 'squarespace-meeting'::text, 'joomla-jevents'::text, 'ocfa-azure-blob'::text, 'wordpress-meeting-archive'::text, 'civicclerk'::text, 'primegov'::text, 'escribe'::text, 'destiny'::text, 'revize'::text, 'wordpress-year-pages'::text, 'dnn-digital-assets'::text, 'laserfiche-portal'::text, 'agendalink'::text])))
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE SEQUENCE public.mtg_bodies_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mtg_bodies_id_seq OWNED BY public.mtg_bodies.id;

CREATE TABLE public.mtg_meeting_agenda_docs (
    meeting_id integer NOT NULL,
    document_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
)
WITH (vacuum_truncate='false');

CREATE TABLE public.mtg_meetings (
    id integer NOT NULL,
    body_id integer NOT NULL,
    date date NOT NULL,
    meeting_type text NOT NULL,
    name text NOT NULL,
    agenda_url text,
    minutes_url text,
    video_url text,
    agenda_status text DEFAULT 'pending'::text NOT NULL,
    minutes_content text,
    scraped_at timestamp with time zone DEFAULT now() NOT NULL,
    name_tsv tsvector DEFAULT ''::tsvector NOT NULL,
    minutes_tsv tsvector DEFAULT ''::tsvector NOT NULL,
    transcript_vault_id uuid,
    minutes_vault_id uuid,
    is_primary boolean DEFAULT false NOT NULL,
    agenda_doc_id uuid,
    platform_modified_signal text,
    reopen_first_attempt_at timestamp with time zone,
    reopen_last_stranded_count integer,
    source_unplaced text[],
    source_unserved text[],
    agenda_extract_url text,
    start_time time without time zone,
    location text,
    CONSTRAINT mtg_meetings_agenda_extract_url_not_blank CHECK (((agenda_extract_url IS NULL) OR (agenda_extract_url ~ '[^[:space:]]'::text))),
    CONSTRAINT mtg_meetings_agenda_status_known CHECK ((agenda_status = ANY (ARRAY['pending'::text, 'parsed'::text, 'empty'::text, 'scheduled'::text]))),
    CONSTRAINT mtg_meetings_agenda_url_not_blank CHECK (((agenda_url IS NULL) OR (agenda_url ~ '[^[:space:]]'::text))),
    CONSTRAINT mtg_meetings_location_not_blank CHECK (((location IS NULL) OR (location ~ '[^[:space:]]'::text))),
    CONSTRAINT mtg_meetings_meeting_type_known CHECK ((meeting_type = ANY (ARRAY['regular'::text, 'special'::text, 'adjourned'::text, 'closed-session'::text, 'study-session'::text, 'continuance'::text, 'cancelled'::text]))),
    CONSTRAINT mtg_meetings_minutes_url_not_blank CHECK (((minutes_url IS NULL) OR (minutes_url ~ '[^[:space:]]'::text))),
    CONSTRAINT mtg_meetings_scheduled_invariants CHECK (((agenda_status <> 'scheduled'::text) OR ((is_primary = false) AND (agenda_url IS NULL) AND (agenda_extract_url IS NULL) AND (agenda_doc_id IS NULL) AND (minutes_url IS NULL) AND (minutes_vault_id IS NULL) AND (minutes_content IS NULL) AND (video_url IS NULL) AND (transcript_vault_id IS NULL) AND (meeting_type <> 'cancelled'::text)))),
    CONSTRAINT mtg_meetings_source_unplaced_titled CHECK (((source_unplaced IS NULL) OR (array_position(source_unplaced, NULL::text) IS NULL))),
    CONSTRAINT mtg_meetings_source_unserved_titled CHECK (((source_unserved IS NULL) OR (array_position(source_unserved, NULL::text) IS NULL))),
    CONSTRAINT mtg_meetings_start_time_wall_clock CHECK (((start_time IS NULL) OR (start_time < '24:00:00'::time without time zone))),
    CONSTRAINT mtg_meetings_video_url_not_blank CHECK (((video_url IS NULL) OR (video_url ~ '[^[:space:]]'::text)))
)
WITH (vacuum_truncate='false', toast.vacuum_truncate='false');

CREATE SEQUENCE public.mtg_meetings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mtg_meetings_id_seq OWNED BY public.mtg_meetings.id;

CREATE TABLE public.mtg_scheduled_links (
    meeting_id integer NOT NULL,
    agenda_url text,
    video_url text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mtg_scheduled_links_agenda_url_http CHECK (((agenda_url IS NULL) OR (agenda_url ~ '^https?://[^[:space:]]+$'::text))),
    CONSTRAINT mtg_scheduled_links_at_least_one_url CHECK (((agenda_url IS NOT NULL) OR (video_url IS NOT NULL))),
    CONSTRAINT mtg_scheduled_links_video_url_http CHECK (((video_url IS NULL) OR (video_url ~ '^https?://[^[:space:]]+$'::text)))
)
WITH (vacuum_truncate='false');

ALTER TABLE ONLY public.mtg_agenda_items ALTER COLUMN id SET DEFAULT nextval('public.mtg_agenda_items_id_seq'::regclass);

ALTER TABLE ONLY public.mtg_attachments ALTER COLUMN id SET DEFAULT nextval('public.mtg_attachments_id_seq'::regclass);

ALTER TABLE ONLY public.mtg_bodies ALTER COLUMN id SET DEFAULT nextval('public.mtg_bodies_id_seq'::regclass);

ALTER TABLE ONLY public.mtg_meetings ALTER COLUMN id SET DEFAULT nextval('public.mtg_meetings_id_seq'::regclass);

ALTER TABLE ONLY public.document_categories
    ADD CONSTRAINT document_categories_pkey PRIMARY KEY (slug);

ALTER TABLE ONLY public.document_category_links
    ADD CONSTRAINT document_category_links_pkey PRIMARY KEY (document_id, category);

ALTER TABLE ONLY public.document_minutes_checks
    ADD CONSTRAINT document_minutes_checks_pkey PRIMARY KEY (document_id, meeting_date);

ALTER TABLE ONLY public.document_pages
    ADD CONSTRAINT document_pages_doc_page_unique UNIQUE (document_id, page_number);

ALTER TABLE ONLY public.document_pages
    ADD CONSTRAINT document_pages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.document_tombstones
    ADD CONSTRAINT document_tombstones_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mtg_agenda_items
    ADD CONSTRAINT mtg_agenda_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mtg_attachments
    ADD CONSTRAINT mtg_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mtg_bodies
    ADD CONSTRAINT mtg_bodies_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mtg_bodies
    ADD CONSTRAINT mtg_bodies_tenant_id_jurisdiction_slug_key UNIQUE (tenant_id, jurisdiction, slug);

ALTER TABLE ONLY public.mtg_meeting_agenda_docs
    ADD CONSTRAINT mtg_meeting_agenda_docs_pkey PRIMARY KEY (meeting_id, document_id);

ALTER TABLE ONLY public.mtg_meetings
    ADD CONSTRAINT mtg_meetings_id_body_id_key UNIQUE (id, body_id);

ALTER TABLE ONLY public.mtg_meetings
    ADD CONSTRAINT mtg_meetings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mtg_scheduled_links
    ADD CONSTRAINT mtg_scheduled_links_pkey PRIMARY KEY (meeting_id);

CREATE INDEX document_tombstones_canonical_idx ON public.document_tombstones USING btree (canonical_id) WHERE (canonical_id IS NOT NULL);

CREATE INDEX document_tombstones_held_source ON public.document_tombstones USING btree (tenant_id, public.doc_dedup_group_key(tenant_id, source), category) WHERE holds_source;

CREATE INDEX document_tombstones_source_idx ON public.document_tombstones USING btree (tenant_id, source, category);

CREATE INDEX document_tombstones_tenant_idx ON public.document_tombstones USING btree (tenant_id);

CREATE INDEX documents_dedup_group_key_idx ON public.documents USING btree (public.doc_dedup_group_key(tenant_id, source), category) WHERE (source <> ''::text);

CREATE UNIQUE INDEX documents_tenant_content_hash_fileless_unique ON public.documents USING btree (tenant_id, content_hash) WHERE (file_sha256 IS NULL);

CREATE UNIQUE INDEX documents_tenant_file_sha256_unique ON public.documents USING btree (tenant_id, file_sha256) WHERE (file_sha256 IS NOT NULL);

CREATE INDEX idx_document_categories_tenant_id ON public.document_categories USING btree (tenant_id) WHERE (tenant_id IS NOT NULL);

CREATE INDEX idx_document_category_links_category_document ON public.document_category_links USING btree (category, document_id);

CREATE INDEX idx_document_minutes_checks_verified_cover ON public.document_minutes_checks USING btree (tenant_id, document_id, meeting_date) INCLUDE (rule_version, content_revision, content_hash, page_count) WHERE (reason = 'verified'::text);

CREATE INDEX idx_document_pages_document_id ON public.document_pages USING btree (document_id);

CREATE INDEX idx_document_pages_tenant_id ON public.document_pages USING btree (tenant_id);

CREATE INDEX idx_document_pages_rum ON public.document_pages USING rum (content_tsv rum_tsvector_ops);

CREATE INDEX idx_documents_meeting_date ON public.documents USING btree (meeting_date) WHERE (meeting_date IS NOT NULL);

CREATE INDEX idx_documents_metadata_gin ON public.documents USING gin (metadata);

CREATE INDEX idx_documents_minutes_verify_cover ON public.documents USING btree (tenant_id, id) INCLUDE (category, meeting_date, minutes_rule_version, content_revision, content_hash, page_count) WHERE (category ~~ '%.minutes'::text);

CREATE INDEX idx_documents_public_search_cover ON public.documents USING btree (tenant_id, category) INCLUDE (id, meeting_date);

CREATE INDEX idx_documents_tenant_category ON public.documents USING btree (tenant_id, category);

CREATE INDEX idx_documents_tenant_id ON public.documents USING btree (tenant_id);

CREATE INDEX idx_documents_tenant_source ON public.documents USING btree (tenant_id, source) WHERE (source <> ''::text);

CREATE INDEX idx_mtg_agenda_items_meeting_id ON public.mtg_agenda_items USING btree (meeting_id);

CREATE INDEX idx_mtg_agenda_items_search ON public.mtg_agenda_items USING gin (search_tsv);

CREATE INDEX idx_mtg_attachments_agenda_item_id ON public.mtg_attachments USING btree (agenda_item_id);

CREATE INDEX idx_mtg_attachments_canonical_url ON public.mtg_attachments USING btree (canonical_url);

CREATE INDEX idx_mtg_attachments_extract_disposition ON public.mtg_attachments USING btree (extract_disposition) WHERE (extract_disposition IS NOT NULL);

CREATE INDEX idx_mtg_attachments_recovery_url ON public.mtg_attachments USING btree (recovery_url) WHERE (recovery_url IS NOT NULL);

CREATE INDEX idx_mtg_attachments_search ON public.mtg_attachments USING gin (search_tsv);

CREATE INDEX idx_mtg_attachments_vault_doc_id ON public.mtg_attachments USING btree (vault_doc_id) WHERE (vault_doc_id IS NOT NULL);

CREATE INDEX idx_mtg_bodies_tenant ON public.mtg_bodies USING btree (tenant_id);

CREATE INDEX idx_mtg_meeting_agenda_docs_document_id ON public.mtg_meeting_agenda_docs USING btree (document_id);

CREATE INDEX idx_mtg_meetings_agenda_doc_id ON public.mtg_meetings USING btree (agenda_doc_id) WHERE (agenda_doc_id IS NOT NULL);

CREATE INDEX idx_mtg_meetings_body_id ON public.mtg_meetings USING btree (body_id);

CREATE INDEX idx_mtg_meetings_date ON public.mtg_meetings USING btree (date);

CREATE INDEX idx_mtg_meetings_minutes_tsv ON public.mtg_meetings USING gin (minutes_tsv);

CREATE INDEX idx_mtg_meetings_minutes_vault_id ON public.mtg_meetings USING btree (minutes_vault_id) WHERE (minutes_vault_id IS NOT NULL);

CREATE INDEX idx_mtg_meetings_name_tsv ON public.mtg_meetings USING gin (name_tsv);

CREATE INDEX idx_mtg_meetings_reopen_streak ON public.mtg_meetings USING btree (reopen_first_attempt_at) WHERE (reopen_first_attempt_at IS NOT NULL);

CREATE INDEX idx_mtg_meetings_transcript_vault_id ON public.mtg_meetings USING btree (transcript_vault_id) WHERE (transcript_vault_id IS NOT NULL);

CREATE INDEX mtg_meetings_agenda_url_idx ON public.mtg_meetings USING btree (agenda_url) WHERE ((agenda_url IS NOT NULL) AND (agenda_url <> ''::text));

CREATE UNIQUE INDEX mtg_meetings_one_primary_per_body_date ON public.mtg_meetings USING btree (body_id, date) WHERE (is_primary = true);

ALTER TABLE ONLY public.document_category_links
    ADD CONSTRAINT document_category_links_category_fkey FOREIGN KEY (category) REFERENCES public.document_categories(slug);

ALTER TABLE ONLY public.document_category_links
    ADD CONSTRAINT document_category_links_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.document_minutes_checks
    ADD CONSTRAINT document_minutes_checks_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.document_pages
    ADD CONSTRAINT document_pages_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_category_fkey FOREIGN KEY (category) REFERENCES public.document_categories(slug) ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE ONLY public.mtg_agenda_items
    ADD CONSTRAINT mtg_agenda_items_meeting_id_fkey FOREIGN KEY (meeting_id) REFERENCES public.mtg_meetings(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mtg_attachments
    ADD CONSTRAINT mtg_attachments_agenda_item_id_fkey FOREIGN KEY (agenda_item_id) REFERENCES public.mtg_agenda_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mtg_attachments
    ADD CONSTRAINT mtg_attachments_vault_doc_id_fkey FOREIGN KEY (vault_doc_id) REFERENCES public.documents(id);

ALTER TABLE ONLY public.mtg_meeting_agenda_docs
    ADD CONSTRAINT mtg_meeting_agenda_docs_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mtg_meeting_agenda_docs
    ADD CONSTRAINT mtg_meeting_agenda_docs_meeting_id_fkey FOREIGN KEY (meeting_id) REFERENCES public.mtg_meetings(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mtg_meetings
    ADD CONSTRAINT mtg_meetings_agenda_doc_id_fkey FOREIGN KEY (agenda_doc_id) REFERENCES public.documents(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.mtg_meetings
    ADD CONSTRAINT mtg_meetings_body_id_fkey FOREIGN KEY (body_id) REFERENCES public.mtg_bodies(id);

ALTER TABLE ONLY public.mtg_meetings
    ADD CONSTRAINT mtg_meetings_minutes_vault_id_fkey FOREIGN KEY (minutes_vault_id) REFERENCES public.documents(id);

ALTER TABLE ONLY public.mtg_meetings
    ADD CONSTRAINT mtg_meetings_transcript_vault_id_fkey FOREIGN KEY (transcript_vault_id) REFERENCES public.documents(id);

ALTER TABLE ONLY public.mtg_scheduled_links
    ADD CONSTRAINT mtg_scheduled_links_meeting_id_fkey FOREIGN KEY (meeting_id) REFERENCES public.mtg_meetings(id) ON DELETE CASCADE;

CREATE INDEX idx_documents_doc_tsv
    ON public.documents USING gin (doc_tsv);

CREATE OR REPLACE FUNCTION public.mtg_attachment_kind(p_parsed text, p_document uuid) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT CASE
           WHEN p_parsed <> 'other' THEN p_parsed
           WHEN first_page.head ~ '(^|[^\\])\m(AGENDA|STAFF) ?REPORT\M'
             OR first_page.head ~ '\mRECOMMENDED ACTIONS? ?:'
             OR first_page.head ~ '\mPREPARED BY:.{0,200}\mRECOMMENDED ACTIONS?\M'
           THEN 'staff_report'
           WHEN first_page.head ~ '^ ?(ORDINANCE|RESOLUTION) (NO\.?|NUMBER) ?[0-9][0-9A-Z-]* ?(AN ORDINANCE|A RESOLUTION)\M'
           THEN 'resolution'
           ELSE p_parsed
         END
    FROM (SELECT coalesce((SELECT upper(left(regexp_replace(p.content, '\s+', ' ', 'g'), 300))
                             FROM document_pages p
                            WHERE p.document_id = p_document
                            ORDER BY p.page_number
                            LIMIT 1), '') AS head) first_page
$$;

CREATE OR REPLACE FUNCTION public.document_minutes_verified(p_document_id uuid, p_date date) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM documents d JOIN document_minutes_checks c ON c.document_id = d.id
     WHERE d.id = p_document_id AND c.tenant_id = d.tenant_id
       AND c.meeting_date = p_date AND c.content_revision = d.content_revision
       AND c.content_hash = d.content_hash AND c.rule_version = d.minutes_rule_version
       AND c.page_count = d.page_count AND c.reason = 'verified'
  )
$$;

CREATE OR REPLACE FUNCTION public.document_minutes_sitting_grade(
  p_document_id uuid,
  p_body_id integer,
  p_date date,
  p_meeting_type text
) RETURNS smallint
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN c.recorded_sittings IS NULL
          OR cardinality(c.recorded_sittings) = 0
          OR p_meeting_type IN ('continuance', 'cancelled')
          OR p_meeting_type = ANY(c.recorded_sittings)
          OR (
            p_meeting_type = 'special'
            AND 'study-session' = ANY(c.recorded_sittings)
            AND NOT EXISTS (
              SELECT 1
                FROM mtg_meetings sib
               WHERE sib.body_id = p_body_id
                 AND sib.date = p_date
                 AND sib.meeting_type = 'study-session'
                 AND sib.agenda_status <> 'scheduled'
            )
          )
          OR (
            p_meeting_type = 'study-session'
            AND 'special' = ANY(c.recorded_sittings)
            AND NOT EXISTS (
              SELECT 1
                FROM mtg_meetings sib
               WHERE sib.body_id = p_body_id
                 AND sib.date = p_date
                 AND sib.meeting_type = 'special'
                 AND sib.agenda_status <> 'scheduled'
            )
          )
          OR (
            p_meeting_type = 'adjourned'
            AND 'regular' = ANY(c.recorded_sittings)
            AND NOT EXISTS (
              SELECT 1
                FROM mtg_meetings sib
               WHERE sib.body_id = p_body_id
                 AND sib.date = p_date
                 AND sib.meeting_type = 'regular'
                 AND sib.agenda_status <> 'scheduled'
            )
          )
          OR (
            p_meeting_type = 'adjourned'
            AND 'special' = ANY(c.recorded_sittings)
            AND NOT ('closed-session' = ANY(c.recorded_sittings))
            AND NOT EXISTS (
              SELECT 1
                FROM mtg_meetings sib
               WHERE sib.body_id = p_body_id
                 AND sib.date = p_date
                 AND sib.meeting_type = 'special'
                 AND sib.agenda_status <> 'scheduled'
            )
          )
          THEN 3::smallint
        WHEN EXISTS (
          SELECT 1
            FROM mtg_meetings sib
            LEFT JOIN documents sib_d
              ON sib_d.id = sib.minutes_vault_id
            LEFT JOIN document_minutes_checks sib_c
              ON sib_c.document_id = sib.minutes_vault_id
             AND sib_c.tenant_id = sib_d.tenant_id
             AND sib_c.meeting_date = p_date
             AND sib_c.content_revision = sib_d.content_revision
             AND sib_c.content_hash = sib_d.content_hash
             AND sib_c.page_count = sib_d.page_count
             AND sib_c.rule_version = sib_d.minutes_rule_version
           WHERE sib.body_id = p_body_id
             AND sib.date = p_date
             AND sib.meeting_type <> 'cancelled'
             AND sib.agenda_status <> 'scheduled'
             AND sib.meeting_type <> p_meeting_type
             AND sib.meeting_type = ANY(c.recorded_sittings)
             AND (
               sib.minutes_vault_id = p_document_id
               OR (
                 c.recorded_call_time IS NOT NULL
                 AND sib.minutes_vault_id IS NOT NULL
                 AND sib_d.minutes_rule_version >= 25
                 AND sib_c.reason = 'verified'
                 AND sib_c.recorded_call_time = c.recorded_call_time
                 AND sib_c.recorded_sittings IS NOT NULL
                 AND sib_c.recorded_sittings && c.recorded_sittings
               )
             )
        )
          THEN 1::smallint
        ELSE 2::smallint
      END
        FROM documents d
        JOIN document_minutes_checks c ON c.document_id = d.id
       WHERE d.id = p_document_id
         AND c.tenant_id = d.tenant_id
         AND c.meeting_date = p_date
         AND c.content_revision = d.content_revision
         AND c.content_hash = d.content_hash
         AND c.rule_version = d.minutes_rule_version
         AND c.page_count = d.page_count
         AND c.reason = 'verified'
    ),
    0::smallint
  )
$$;

CREATE OR REPLACE FUNCTION public.document_minutes_reject_old_rule() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE active_rule integer;
BEGIN
  SELECT minutes_rule_version INTO active_rule FROM documents
   WHERE id = NEW.document_id FOR NO KEY UPDATE;
  IF NEW.rule_version < active_rule THEN
    RAISE EXCEPTION 'MINUTES_RULE_OUTDATED: document % uses rule %, attempted %',
      NEW.document_id, active_rule, NEW.rule_version;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.document_pages_advance_revision_new() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  UPDATE documents d
     SET content_revision = d.content_revision + 1,
         doc_tsv = COALESCE(
           (
             SELECT array_to_tsvector(array_agg(DISTINCT u.lexeme))
               FROM public.document_pages p
               CROSS JOIN LATERAL unnest(p.content_tsv) AS u
              WHERE p.document_id = d.id
                AND p.content_tsv IS NOT NULL
           ),
           ''::tsvector
         )
   WHERE d.id IN (SELECT DISTINCT document_id FROM changed_pages);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.document_pages_advance_revision_updated() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  UPDATE documents d
     SET content_revision = d.content_revision + 1,
         doc_tsv = COALESCE(
           (
             SELECT array_to_tsvector(array_agg(DISTINCT u.lexeme))
               FROM public.document_pages p
               CROSS JOIN LATERAL unnest(p.content_tsv) AS u
              WHERE p.document_id = d.id
                AND p.content_tsv IS NOT NULL
           ),
           ''::tsvector
         )
   WHERE d.id IN (SELECT document_id FROM previous_pages
                  UNION SELECT document_id FROM changed_pages);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.documents_record_tombstone_successor() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.source <> '' THEN
    UPDATE document_tombstones
       SET canonical_id = NEW.id
     WHERE tenant_id = NEW.tenant_id
       AND source = NEW.source
       AND category = NEW.category
       AND canonical_id IS NULL
       AND NOT refuses_successor
       AND id <> NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.documents_write_tombstone() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO document_tombstones (
    id, tenant_id, title, source, category, format,
    page_count, content_hash, metadata, meeting_date, reason
  )
  VALUES (
    OLD.id, OLD.tenant_id, OLD.title, OLD.source, OLD.category, OLD.format,
    OLD.page_count, OLD.content_hash, OLD.metadata, OLD.meeting_date,
    COALESCE(NULLIF(current_setting('archive.delete_reason', true), ''), '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.mtg_agenda_items_tsv_trigger() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.search_tsv := to_tsvector('english',
    COALESCE(NEW.title, '') || ' ' ||
    COALESCE(NEW.description, ''));
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.mtg_attachments_tsv_trigger() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.search_tsv := to_tsvector('english',
    COALESCE(NEW.title, '') || ' ' ||
    COALESCE(NEW.content, ''));
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.mtg_meetings_minutes_tsv_trigger() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.minutes_tsv := to_tsvector('english', COALESCE(NEW.minutes_content, ''));
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.mtg_meetings_name_tsv_trigger() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.name_tsv := to_tsvector('english', COALESCE(NEW.name, ''));
  RETURN NEW;
END
$$;

CREATE TRIGGER document_minutes_rule_guard
    BEFORE INSERT OR UPDATE ON public.document_minutes_checks
    FOR EACH ROW EXECUTE FUNCTION public.document_minutes_reject_old_rule();

CREATE TRIGGER document_pages_revision_delete
    AFTER DELETE ON public.document_pages
    REFERENCING OLD TABLE AS changed_pages
    FOR EACH STATEMENT EXECUTE FUNCTION public.document_pages_advance_revision_new();

CREATE TRIGGER document_pages_revision_insert
    AFTER INSERT ON public.document_pages
    REFERENCING NEW TABLE AS changed_pages
    FOR EACH STATEMENT EXECUTE FUNCTION public.document_pages_advance_revision_new();

CREATE TRIGGER document_pages_revision_update
    AFTER UPDATE ON public.document_pages
    REFERENCING OLD TABLE AS previous_pages NEW TABLE AS changed_pages
    FOR EACH STATEMENT EXECUTE FUNCTION public.document_pages_advance_revision_updated();

CREATE TRIGGER documents_record_tombstone_successor_after_write
    AFTER INSERT OR UPDATE OF tenant_id, source, category ON public.documents
    FOR EACH ROW EXECUTE FUNCTION public.documents_record_tombstone_successor();

CREATE TRIGGER documents_tombstone_before_delete
    BEFORE DELETE ON public.documents
    FOR EACH ROW EXECUTE FUNCTION public.documents_write_tombstone();

CREATE TRIGGER trg_mtg_agenda_items_tsv
    BEFORE INSERT OR UPDATE ON public.mtg_agenda_items
    FOR EACH ROW EXECUTE FUNCTION public.mtg_agenda_items_tsv_trigger();

CREATE TRIGGER trg_mtg_attachments_tsv
    BEFORE INSERT OR UPDATE ON public.mtg_attachments
    FOR EACH ROW EXECUTE FUNCTION public.mtg_attachments_tsv_trigger();

CREATE TRIGGER trg_mtg_meetings_minutes_tsv
    BEFORE INSERT OR UPDATE OF minutes_content ON public.mtg_meetings
    FOR EACH ROW EXECUTE FUNCTION public.mtg_meetings_minutes_tsv_trigger();

CREATE TRIGGER trg_mtg_meetings_name_tsv
    BEFORE INSERT OR UPDATE OF name ON public.mtg_meetings
    FOR EACH ROW EXECUTE FUNCTION public.mtg_meetings_name_tsv_trigger();


CREATE TABLE IF NOT EXISTS public.export_counts (
    table_name text NOT NULL,
    city text NOT NULL,
    n bigint NOT NULL,
    PRIMARY KEY (table_name, city)
);

GRANT USAGE ON SCHEMA public TO archive_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO archive_reader;
ALTER ROLE archive_reader SET default_transaction_read_only = on;
