import { PUBLIC_PORTAL_CATEGORY_SLUGS, SCORECARD_FLOOR_DATE, isServablePortalCategory } from "@councilalerts/public-portal";
import {
  AGENCY_KIND_LABELS,
  AGENCY_KIND_ORDER,
  PUBLISHED_JURISDICTIONS,
  resolveCategoryLabels,
} from "@councilalerts/shared";
import type {
  PublicPoolCatalogCounts,
  PublicPoolCategoryCount,
  PublicPoolDistinctCount,
} from "../archive-types.js";
import type {
  PublicSearchReads,
} from "../reads.js";
import type {
  PublicCatalogBodyJson,
  PublicCatalogCategoryJson,
  PublicCatalogJurisdictionJson,
  PublicCatalogKindJson,
  PublicCatalogResponseJson,
} from "../public-search-types/catalog.js";
import {
  earlierDate,
  laterDate,
} from "../public-search-types/catalog.js";

export async function handlePublicCatalog<Pool>(
  hooks: PublicSearchReads<Pool>,
): Promise<PublicCatalogResponseJson> {
  const counts = await hooks.catalogPublicPool(
    hooks.getPool(),
    PUBLIC_PORTAL_CATEGORY_SLUGS,

    SCORECARD_FLOOR_DATE,
  );
  return buildPublicCatalog(counts, SCORECARD_FLOOR_DATE);
}

export function buildPublicCatalog(
  counts: PublicPoolCatalogCounts,
  floorDate: string,
): PublicCatalogResponseJson {
  const countsByCategory = new Map<string, PublicPoolCategoryCount>();
  for (const row of counts.categories) {
    if (isServablePortalCategory(row.category)) {
      countsByCategory.set(row.category, row);
    }
  }
  const distinct = indexDistinct(counts.distinct);
  const jurisdictions: PublicCatalogJurisdictionJson[] = PUBLISHED_JURISDICTIONS.map(
    (published) => {
      const bodies = buildBodies(published.jurisdiction, countsByCategory, distinct);
      return {
        jurisdiction: published.jurisdiction,
        jurisdictionLabel: resolveCategoryLabels(published.jurisdiction).jurisdictionLabel,
        kind: published.kind,
        basis: published.basis,
        documents: distinct.get(distinctKey(published.jurisdiction, null)) ?? 0,
        oldestMeetingDate: bodies.reduce<string | null>(
          (earliest, b) => earlierDate(earliest, b.oldestMeetingDate),
          null,
        ),
        newestMeetingDate: bodies.reduce<string | null>(
          (latest, b) => laterDate(latest, b.newestMeetingDate),
          null,
        ),
        lastIngestedAt: bodies.reduce<string | null>(
          (latest, b) => laterDate(latest, b.lastIngestedAt),
          null,
        ),
        bodies,
      };
    },
  );
  return {
    floorDate,
    documents: distinct.get(distinctKey(null, null)) ?? 0,
    kinds: buildKinds(jurisdictions),
    jurisdictions,
  };
}

function buildKinds(
  jurisdictions: readonly PublicCatalogJurisdictionJson[],
): readonly PublicCatalogKindJson[] {
  const present = new Set(jurisdictions.map((j) => j.kind));
  return AGENCY_KIND_ORDER
    .filter((kind) => present.has(kind))
    .map((kind) => ({ kind, kindLabel: AGENCY_KIND_LABELS[kind] }));
}

function distinctKey(jurisdiction: string | null, body: string | null): string {
  return `${String(jurisdiction)}\u0000${String(body)}`;
}

function indexDistinct(
  rows: readonly PublicPoolDistinctCount[],
): ReadonlyMap<string, number> {
  const index = new Map<string, number>();
  for (const row of rows) {
    index.set(distinctKey(row.jurisdiction, row.body), row.documents);
  }
  return index;
}

function buildBodies(
  jurisdiction: string,
  countsByCategory: ReadonlyMap<string, PublicPoolCategoryCount>,
  distinct: ReadonlyMap<string, number>,
): readonly PublicCatalogBodyJson[] {
  const prefix = `${jurisdiction}.`;
  const categoriesByBody = new Map<string, PublicCatalogCategoryJson[]>();
  for (const slug of PUBLIC_PORTAL_CATEGORY_SLUGS) {
    if (!slug.startsWith(prefix)) continue;
    const secondDot = slug.indexOf(".", prefix.length);
    const body = slug.slice(prefix.length, secondDot);
    const docType = slug.slice(secondDot + 1);
    const list = categoriesByBody.get(body) ?? [];
    list.push(buildCategory(slug, docType, countsByCategory.get(slug)));
    categoriesByBody.set(body, list);
  }
  const bodies: PublicCatalogBodyJson[] = [];
  for (const [body, categories] of categoriesByBody) {
    bodies.push({
      body,
      bodyLabel: resolveCategoryLabels(`${jurisdiction}.${body}`).bodyLabel,
      documents: distinct.get(distinctKey(jurisdiction, body)) ?? 0,
      oldestMeetingDate: categories.reduce<string | null>(
        (earliest, c) => earlierDate(earliest, c.oldestMeetingDate),
        null,
      ),
      newestMeetingDate: categories.reduce<string | null>(
        (latest, c) => laterDate(latest, c.newestMeetingDate),
        null,
      ),
      lastIngestedAt: categories.reduce<string | null>(
        (latest, c) => laterDate(latest, c.lastIngestedAt),
        null,
      ),
      categories,
    });
  }
  return bodies;
}

function buildCategory(
  slug: string,
  docType: string,
  count: PublicPoolCategoryCount | undefined,
): PublicCatalogCategoryJson {
  const docTypeLabel = resolveCategoryLabels(slug).docTypeLabel;
  if (count === undefined) {
    return {
      category: slug,
      docType,
      docTypeLabel,
      documents: 0,
      oldestMeetingDate: null,
      newestMeetingDate: null,
      lastIngestedAt: null,
    };
  }
  return {
    category: slug,
    docType,
    docTypeLabel,
    documents: count.documents,
    oldestMeetingDate: count.oldestMeetingDate,
    newestMeetingDate: count.newestMeetingDate,
    lastIngestedAt: count.lastIngestedAt,
  };
}
