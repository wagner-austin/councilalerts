import {
  type SchemaFeatures,
} from "@councilalerts/db";

export const SCHEMA_FEATURES: SchemaFeatures = {
  tables: [
    "document_minutes_checks",
    "watcher_configs",
    "watcher_seen",
    "watcher_runs",
    "mtg_bodies",
    "mtg_meetings",
    "mtg_scheduled_links",
    "mtg_scheduled_retirements",
    "mtg_platform_keys",
    "mtg_agenda_items",
    "mtg_attachments",

    "mtg_transcript_segments",

    "ocr_page_words",
  ],
  columns: [
    ["documents", "content_revision"],
    ["documents", "minutes_rule_version"],

    ["document_minutes_checks", "corroboration_proofs"],
    ["document_minutes_checks", "corroboration_input_hash"],
    ["document_minutes_checks", "recorded_sittings"],
    ["document_minutes_checks", "recorded_call_time"],
    ["watcher_configs", "tenant_id"],
    ["watcher_configs", "actions"],
    ["watcher_configs", "last_reconciled_at"],
    ["watcher_seen", "watcher_id"],
    ["watcher_seen", "item_key"],

    ["watcher_seen", "retry_eligible_after"],
    ["watcher_seen", "last_failure_at"],

    ["watcher_seen", "failure_streak"],
    ["watcher_seen", "ever_resolved"],
    ["watcher_seen", "first_seen_at"],
    ["watcher_runs", "watcher_id"],
    ["watcher_runs", "status"],
    ["watcher_runs", "error_message"],

    ["watcher_runs", "items_skipped"],
    ["watcher_runs", "items_pending"],

    ["watcher_runs", "source_candidate_count"],

    ["watcher_runs", "source_since_floor_count"],

    ["watcher_runs", "source_recorded_members"],

    ["watcher_runs", "source_unfiled_listings"],

    ["watcher_runs", "source_recorded_recordings"],

    ["watcher_runs", "targeted_platform_keys"],

    ["mtg_bodies", "platform"],

    ["mtg_bodies", "jurisdiction"],
    ["mtg_bodies", "tenant_id"],
    ["mtg_bodies", "slug"],
    ["mtg_meetings", "body_id"],
    ["mtg_meetings", "date"],

    ["mtg_meetings", "is_primary"],

    ["mtg_meetings", "source_unplaced"],

    ["mtg_meetings", "source_unserved"],

    ["mtg_meetings", "agenda_extract_url"],
    ["mtg_meetings", "agenda_doc_id"],

    ["mtg_meetings", "start_time"],
    ["mtg_meetings", "location"],

    ["mtg_meetings", "agenda_status"],
    ["mtg_scheduled_retirements", "original_meeting_id"],
    ["mtg_scheduled_retirements", "retired_reason"],
    ["mtg_scheduled_retirements", "platform_keys"],

    ["mtg_scheduled_links", "meeting_id"],
    ["mtg_scheduled_links", "agenda_url"],
    ["mtg_scheduled_links", "video_url"],
    ["mtg_meeting_agenda_docs", "document_id"],

    ["mtg_platform_keys", "meeting_id"],
    ["mtg_platform_keys", "body_id"],

    ["mtg_platform_keys", "parse_revision"],
    ["mtg_platform_keys", "key_type"],
    ["mtg_platform_keys", "key_value"],
    ["mtg_agenda_items", "meeting_id"],

    ["mtg_agenda_items", "position"],
    ["mtg_transcript_segments", "meeting_id"],

    ["mtg_attachments", "vault_doc_id"],
    ["mtg_attachments", "agenda_item_id"],

    ["mtg_attachments", "extract_disposition"],

    ["mtg_attachments", "recovery_url"],

    ["extract_jobs", "source_canonical"],

    ["mtg_attachments", "canonical_url"],

    ["mtg_attachments", "page_first"],
    ["mtg_attachments", "page_last"],

    ["mtg_attachments", "written_by"],
    ["extract_jobs", "page_first"],
    ["extract_jobs", "page_last"],
    ["documents", "source_page_first"],
    ["documents", "source_page_last"],
    ["mtg_meetings", "minutes_vault_id"],

    ["mtg_meetings", "reopen_first_attempt_at"],
    ["mtg_meetings", "reopen_last_stranded_count"],

    ["documents", "source"],
  ],
};
