import {
  requireNumber,
  requireString,
} from "@councilalerts/shared";
import type {
  DbClient,
} from "../_test_hooks.js";

interface CatalogDocumentsPublicPoolParams {

  readonly tenantId: string;

  readonly allowedCategories: readonly string[];

  readonly floorDate: string;
}

export interface PublicPoolCategoryCount {

  readonly category: string;

  readonly documents: number;

  readonly oldestMeetingDate: string;

  readonly newestMeetingDate: string;

  readonly lastIngestedAt: string;
}

export interface PublicPoolDistinctCount {
  readonly jurisdiction: string | null;
  readonly body: string | null;

  readonly documents: number;
}

export interface PublicPoolCatalogCounts {

  readonly categories: readonly PublicPoolCategoryCount[];

  readonly distinct: readonly PublicPoolDistinctCount[];
}

export function decodePublicPoolCategoryCount(
  row: Readonly<Record<string, unknown>>,
): PublicPoolCategoryCount {
  return {
    category: requireString(row["category"], "catalog.category"),
    documents: requireNumber(row["documents"], "catalog.documents"),
    oldestMeetingDate: requireString(
      row["oldest_meeting_date"],
      "catalog.oldest_meeting_date",
    ),
    newestMeetingDate: requireString(
      row["newest_meeting_date"],
      "catalog.newest_meeting_date",
    ),
    lastIngestedAt: requireString(
      row["last_ingested_at"],
      "catalog.last_ingested_at",
    ),
  };
}

export function decodePublicPoolDistinctCount(
  row: Readonly<Record<string, unknown>>,
): PublicPoolDistinctCount {
  const jurisdiction = decodeNullableText(row["jurisdiction"], "catalog.jurisdiction");
  const body = decodeNullableText(row["body"], "catalog.body");
  if (jurisdiction === null && body !== null) {
    throw new Error(
      `catalog.body '${body}' is named without a jurisdiction; no rollup level produces that`,
    );
  }
  return {
    jurisdiction,
    body,
    documents: requireNumber(row["documents"], "catalog.documents"),
  };
}

function decodeNullableText(value: unknown, field: string): string | null {
  if (value === null) return null;
  return requireString(value, field);
}

const CATEGORY_LEVEL = "category";

const DISTINCT_LEVELS: ReadonlySet<string> = new Set(["body", "jurisdiction", "all"]);

export function partitionPublicPoolCatalogRows(
  rows: readonly Readonly<Record<string, unknown>>[],
): PublicPoolCatalogCounts {
  const categories: PublicPoolCategoryCount[] = [];
  const distinct: PublicPoolDistinctCount[] = [];
  for (const row of rows) {
    const level = requireString(row["level"], "catalog.level");
    if (level === CATEGORY_LEVEL) {
      categories.push(decodePublicPoolCategoryCount(row));
    } else if (DISTINCT_LEVELS.has(level)) {
      distinct.push(decodePublicPoolDistinctCount(row));
    } else {
      throw new Error(
        `catalog.level '${level}' is not one the catalog function defines ` +
          "(category, body, jurisdiction, all)",
      );
    }
  }
  return { categories, distinct };
}

export async function catalogDocumentsPublicPool(
  client: DbClient,
  params: CatalogDocumentsPublicPoolParams,
): Promise<PublicPoolCatalogCounts> {
  if (params.allowedCategories.length === 0) {
    throw new Error(
      "catalogDocumentsPublicPool: allowedCategories must be a non-empty " +
        "allowlist (see PUBLIC_PORTAL_CATEGORY_SLUGS in packages/public-portal/src/public-portal.ts)",
    );
  }
  const result = await client.query(
    "SELECT * FROM public_pool_catalog($1::uuid, $2::text[], $3::date)",
    [params.tenantId, [...params.allowedCategories], params.floorDate],
  );
  return partitionPublicPoolCatalogRows(result.rows);
}
