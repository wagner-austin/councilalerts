import { decodeListedRecording, type ListedRecording } from "@councilalerts/civic-sources";
import { requireArrayOf, requireMember, requireRecord, requireString } from "@councilalerts/shared";

import type { DbClient } from "./_test_hooks.js";

interface SelectSourceListingsParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly itemMembers: readonly string[];
}

export enum SourceListingState {

  Listed = "listed",

  RecordingsUnrecorded = "recordings-unrecorded",

  NotCounted = "not-counted",
}

export interface SourceListing {

  readonly watcherName: string;

  readonly sourceType: string;

  readonly state: SourceListingState;

  readonly listedRecordings: readonly ListedRecording[];
}

export async function selectSourceListings(
  client: DbClient,
  params: SelectSourceListingsParams,
): Promise<readonly SourceListing[]> {
  const result = await client.query(
    `WITH meeting_members AS (
       SELECT mk.key_type || ':' || mk.key_value AS member
         FROM mtg_platform_keys mk
        WHERE mk.meeting_id IN (
              SELECT k.meeting_id
                FROM mtg_platform_keys k
                JOIN mtg_bodies b ON b.id = k.body_id
               WHERE b.tenant_id = $1::uuid AND b.jurisdiction = $2 AND b.slug = $3
                 AND k.key_type || ':' || k.key_value = ANY ($4::text[]))
     )
     SELECT wc.name AS watcher_name,
            wc.source_type,
            CASE WHEN rec.members IS NULL THEN 'not-counted'
                 WHEN rec.recordings IS NULL THEN 'recordings-unrecorded'
                 ELSE 'listed' END AS state,
            COALESCE(
              (SELECT jsonb_agg(e ORDER BY e->>'member' COLLATE "C", e->>'recording' COLLATE "C")
                 FROM jsonb_array_elements(rec.recordings) e
                WHERE e->>'member' IN (SELECT member FROM meeting_members)),
              '[]'::jsonb) AS listed_recordings
       FROM watcher_configs wc
       LEFT JOIN LATERAL (
         SELECT wr.source_recorded_members AS members, wr.source_recorded_recordings AS recordings
           FROM watcher_runs wr
          WHERE wr.watcher_id = wc.id AND wr.source_recorded_members IS NOT NULL
          ORDER BY wr.ran_at DESC
          LIMIT 1
       ) rec ON true
      WHERE wc.enabled
        AND wc.tenant_id = $1::uuid
        AND wc.source_config->>'jurisdiction' = $2
        AND wc.source_config->>'bodySlug' = $3
      ORDER BY wc.name`,
    [params.tenantId, params.jurisdiction, params.bodySlug, params.itemMembers],
  );
  return Object.freeze(result.rows.map(decodeSourceListingRow));
}

export function decodeSourceListingRow(row: Readonly<Record<string, unknown>>): SourceListing {
  return Object.freeze({
    watcherName: requireString(row["watcher_name"], "watcher_configs.name"),
    sourceType: requireString(row["source_type"], "watcher_configs.source_type"),
    state: requireMember(row["state"], "state", SourceListingState),
    listedRecordings: requireArrayOf(row["listed_recordings"], "listed_recordings", (item, field) =>
      decodeListedRecording(requireRecord(item, field), field),
    ),
  });
}
