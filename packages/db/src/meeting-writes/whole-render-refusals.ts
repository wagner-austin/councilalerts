import { DOWNLOAD_TOO_LARGE_PREFIX, LASERFICHE_RENDER_UNFINISHED_PREFIX, requireString } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

interface GetWholeRenderRefusedSourcesParams {

  readonly tenantId: string;

  readonly sources: readonly string[];
}

export async function getWholeRenderRefusedSources(
  client: DbClient,
  params: GetWholeRenderRefusedSourcesParams,
): Promise<ReadonlySet<string>> {
  if (params.sources.length === 0) {
    return Object.freeze(new Set<string>());
  }
  const result = await client.query(
    `SELECT newest.source
       FROM (
         SELECT DISTINCT ON (j.source) j.source, j.status, j.error
           FROM extract_jobs j
          WHERE j.tenant_id = $1::uuid
            AND j.source = ANY($2::text[])
            AND j.page_first IS NULL
          ORDER BY j.source, j.created_at DESC
       ) newest
      WHERE newest.status = 'failed'
        AND (starts_with(newest.error, $3::text) OR starts_with(newest.error, $4::text))`,
    [params.tenantId, [...params.sources], DOWNLOAD_TOO_LARGE_PREFIX, LASERFICHE_RENDER_UNFINISHED_PREFIX],
  );
  const refused = new Set<string>();
  for (const row of result.rows) {
    refused.add(requireString(row["source"], "extract_jobs.source"));
  }
  return Object.freeze(refused);
}
