import type {
  SchemaFeatures,
} from "./schema-check.js";
import type { QueryProbe } from "./query-probe.js";

export const PUBLIC_SEARCH_SCHEMA_FEATURES: SchemaFeatures = {
  tables: [
    "documents",
    "document_pages",
    "document_category_links",
    "tenants",
    "document_minutes_checks",
    "mtg_bodies",
    "mtg_meetings",
    "mtg_scheduled_links",
    "mtg_agenda_items",
    "mtg_attachments",
  ],
  columns: [
    ["documents", "category"],
    ["documents", "meeting_date"],
    ["document_pages", "content_tsv"],
    ["document_category_links", "category"],
    ["documents", "content_revision"],
    ["documents", "minutes_rule_version"],
    ["mtg_bodies", "jurisdiction"],
    ["mtg_bodies", "slug"],
    ["mtg_bodies", "dissolved_on"],
    ["mtg_meetings", "date"],
    ["mtg_meetings", "start_time"],
    ["mtg_meetings", "location"],
    ["mtg_meetings", "meeting_type"],
    ["mtg_meetings", "agenda_status"],
    ["mtg_meetings", "name"],
    ["mtg_meetings", "agenda_url"],
    ["mtg_meetings", "video_url"],
    ["mtg_scheduled_links", "meeting_id"],
    ["mtg_scheduled_links", "agenda_url"],
    ["mtg_scheduled_links", "video_url"],
  ],
};

export const PUBLIC_SEARCH_QUERY_PROBES: readonly QueryProbe[] = [
  {
    name: "minutes search resolves verified meeting dates",
    sql: "SELECT count(*) FROM public_search_matching_documents('00000000-0000-0000-0000-000000000000'::uuid,NULL,NULL,NULL,NULL,ARRAY[]::text[],DATE '2020-01-01')",
  },
  {
    name: "minutes publication requires content evidence",
    sql: "SELECT document_minutes_label_verified('00000000-0000-0000-0000-000000000000'::uuid, 'irvine.council.minutes') AS verified",
  },
  {
    name: "pgvector answers a vector(384) distance",
    sql: "SELECT array_fill(1, ARRAY[384])::vector(384) <=> array_fill(2, ARRAY[384])::vector(384) AS distance",
  },
  {
    name: "full-text search answers a tsvector match",
    sql: "SELECT to_tsvector('english', 'housing element') @@ plainto_tsquery('english', 'housing') AS matched",
  },
];
