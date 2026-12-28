import { parseSearchQuery } from "@councilalerts/search-query-parser";
import { PUBLIC_PORTAL_JURISDICTIONS, resolveCategoryLabels } from "@councilalerts/shared";
import type { ParsedSearchQuery } from "@councilalerts/search-query-parser";
import {
  PublicSearchSort,
} from "@councilalerts/db";
import type {
  PublicSearchParams,
} from "../public-search-types.js";

export interface ResolvedFacets {
  readonly textForFts: string;
  readonly meetingDate: string | undefined;
  readonly categoryPattern: string | undefined;
  readonly jurisdictions: readonly string[] | undefined;
  readonly bodyPattern: string | undefined;

  readonly facetedTokens: readonly string[];

  readonly inferredAxes: InferredAxes;

  readonly sort: PublicSearchSort;

  readonly sortHinted: boolean;
}

interface InferredAxes {
  readonly category: boolean;
  readonly body: boolean;
}

export function resolveFacets(params: PublicSearchParams): ResolvedFacets {
  const parsed: ParsedSearchQuery = parseSearchQuery(params.query);
  const docType = nonEmpty(params.docTypeOverride);
  const jurisdictions = params.jurisdictionsOverride;
  const body = nonEmpty(params.bodyOverride);
  const dateOverride = nonEmpty(params.meetingDateOverride);
  return {
    textForFts: parsed.textForFts,
    meetingDate: dateOverride ?? parsed.meetingDate,
    categoryPattern:
      docType !== undefined ? `%.${docType}` : parsed.categoryPattern,
    jurisdictions: jurisdictions ?? parsedJurisdictions(parsed),
    bodyPattern: body !== undefined ? `%.${body}.%` : parsed.bodyPattern,

    facetedTokens: parsed.facetedTokens.filter(
      (token) => parseSearchQuery(token).jurisdiction === undefined,
    ),
    inferredAxes: {
      category: docType === undefined && parsed.categoryPattern !== undefined,
      body: body === undefined && parsed.bodyPattern !== undefined,
    },
    sort: params.sortOverride ?? (parsed.sortByDate ? PublicSearchSort.Date : PublicSearchSort.Relevance),
    sortHinted: parsed.sortByDate,
  };
}

function parsedJurisdictions(parsed: ParsedSearchQuery): readonly string[] | undefined {
  return parsed.jurisdiction !== undefined ? [parsed.jurisdiction] : undefined;
}

function nonEmpty(raw: string | undefined): string | undefined {
  if (raw === undefined || raw.length === 0) return undefined;
  return raw;
}

export function canRelax(facets: ResolvedFacets): boolean {
  return (
    facets.inferredAxes.category ||
    facets.inferredAxes.body
  );
}

export function relaxFacets(facets: ResolvedFacets): ResolvedFacets {
  const words = [facets.textForFts, ...facets.facetedTokens].filter(
    (part) => part.length > 0,
  );
  return {
    textForFts: words.join(" "),
    meetingDate: facets.meetingDate,
    categoryPattern: facets.inferredAxes.category
      ? undefined
      : facets.categoryPattern,
    jurisdictions: facets.jurisdictions,
    bodyPattern: facets.inferredAxes.body ? undefined : facets.bodyPattern,
    facetedTokens: [],
    inferredAxes: { category: false, body: false },
    sort: facets.sort,
    sortHinted: facets.sortHinted,
  };
}

export function jurisdictionCoverageNotice(facets: ResolvedFacets): string | null {
  const unavailable = (facets.jurisdictions ?? []).filter(
    (slug) => !PUBLIC_PORTAL_JURISDICTIONS.includes(slug),
  );
  if (unavailable.length === 0) return null;
  const names = unavailable.map(
    (slug) => resolveCategoryLabels(`${slug}.council.agenda`).jurisdictionLabel,
  );
  return `Records for ${names.join(", ")} are not published on this search portal. ` +
    "This does not mean the city has no records. Results stay within your selected cities.";
}

export function hasAnyFacet(facets: ResolvedFacets): boolean {
  return (
    facets.meetingDate !== undefined ||
    facets.categoryPattern !== undefined ||
    facets.jurisdictions !== undefined ||
    facets.bodyPattern !== undefined
  );
}
