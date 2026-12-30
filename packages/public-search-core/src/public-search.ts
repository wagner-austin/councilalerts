import { PUBLIC_PORTAL_CATEGORY_SLUGS } from "@councilalerts/public-portal";
import { SCORECARD_FLOOR_DATE } from "@councilalerts/public-portal";
import { buildAndTsquery } from "@councilalerts/shared";
import type {
  PublicSearchMatch,
} from "@councilalerts/db";
import type {
  PublicSearchReads,
} from "./reads.js";
import type {
  PublicSearchParams,
} from "./public-search-types.js";
import type {
  PublicSearchResponseJson,
} from "./public-search-types/hits.js";
import {
  encodePublicSearchResponse,
} from "./public-search-types/hits.js";
import type {
  ResolvedFacets,
} from "./public-search/facets.js";
import {
  canRelax,
  hasAnyFacet,
  jurisdictionCoverageNotice,
  relaxFacets,
  resolveFacets,
} from "./public-search/facets.js";
import {
  _emitSearchLatencyLog,
} from "./public-search/latency.js";
import type {
  PublicSearchDeadline,
} from "./public-search/deadline.js";

export interface PublicSearchOutcome {
  readonly response: PublicSearchResponseJson;
  readonly latencyMs: number;
  readonly embedMs: number;
  readonly sqlMs: number;
}

interface SearchAttempt {

  readonly rows: readonly PublicSearchMatch[];

  readonly total: number;

  readonly totalGroups: number;

  readonly matchingDocuments: number;

  readonly matchingDocumentsCapped?: boolean;

  readonly matchingJurisdictions: number;

  readonly tsquery: string;
  readonly embedMs: number;
  readonly sqlMs: number;
  readonly embeddingUsed: boolean;
}

async function runSearch<Pool>(
  hooks: PublicSearchReads<Pool>,
  pool: Pool,
  params: PublicSearchParams,
  facets: ResolvedFacets,
  deadline: PublicSearchDeadline,
): Promise<SearchAttempt> {
  const tsquery = buildAndTsquery(facets.textForFts);

  deadline.remainingMs();
  const embedStartMs = performance.now();
  const embedding =
    tsquery.length > 0 ? await hooks.embedQuery(facets.textForFts) : undefined;
  const embedMs = Math.round(performance.now() - embedStartMs);

  deadline.remainingMs();
  const sqlStartMs = performance.now();
  const result = await hooks.searchPublicPool(
    pool,
    tsquery,
    embedding,
    params.limit,
    params.offset,
    facets.meetingDate,
    facets.categoryPattern,
    facets.jurisdictions,
    facets.bodyPattern,

    PUBLIC_PORTAL_CATEGORY_SLUGS,

    SCORECARD_FLOOR_DATE,
    facets.sort,
    deadline,
  );
  return {
    rows: result.rows,
    total: result.total,
    totalGroups: result.totalGroups,
    matchingDocuments: result.matchingDocuments,
    ...(result.matchingDocumentsCapped === true ? { matchingDocumentsCapped: true } : {}),
    matchingJurisdictions: result.matchingJurisdictions,
    tsquery,
    embedMs,
    sqlMs: Math.round(performance.now() - sqlStartMs),
    embeddingUsed: embedding !== undefined,
  };
}

export async function handlePublicSearch<Pool>(
  hooks: PublicSearchReads<Pool>,
  deadline: PublicSearchDeadline,
  params: PublicSearchParams,
): Promise<PublicSearchOutcome> {
  return deadline.within(searchWithinDeadline(hooks, deadline, params));
}

async function searchWithinDeadline<Pool>(
  hooks: PublicSearchReads<Pool>,
  deadline: PublicSearchDeadline,
  params: PublicSearchParams,
): Promise<PublicSearchOutcome> {
  const startMs = performance.now();
  const facets = resolveFacets(params);
  const coverageNotice = jurisdictionCoverageNotice(facets);
  const tsquery = buildAndTsquery(facets.textForFts);
  if (tsquery.length === 0 && !hasAnyFacet(facets) && !facets.sortHinted) {

    const latencyMs = Math.round(performance.now() - startMs);
    _emitSearchLatencyLog(hooks, {
      latencyMs,
      embedMs: 0,
      sqlMs: 0,
      query: params.query,
      embeddingUsed: false,
      resultCount: 0,
      returned: 0,
      relaxedFacets: [],
    });
    return {
      response: encodePublicSearchResponse(
        [],
        {
          totalGroups: 0,
          totalMatches: 0,
          matchingDocuments: 0,
          matchingJurisdictions: 0,
          sort: facets.sort,
          wordsTooCommon: false,
          coverageNotice,
        },
        params.offset,
        params.limit,
        [],
        [],
      ),
      latencyMs,
      embedMs: 0,
      sqlMs: 0,
    };
  }

  const pool = hooks.getPool();
  const narrow = await runSearch(hooks, pool, params, facets, deadline);

  const relaxed = narrow.total === 0 && canRelax(facets);
  const widened = relaxed
    ? await runSearch(hooks, pool, params, relaxFacets(facets), deadline)
    : undefined;
  const winner = widened ?? narrow;

  deadline.remainingMs();
  const linksStartMs = performance.now();
  const links =
    winner.rows.length === 0
      ? []
      : await hooks.listCategoryLinks(
        pool,
        winner.rows.map((row) => row.documentId),
      );
  const linksMs = Math.round(performance.now() - linksStartMs);

  deadline.remainingMs();
  const droppedStartMs = performance.now();
  const wordsTooCommon =
    winner.total === 0 && winner.tsquery.length > 0
      ? await hooks.queryWordsAllDropped(pool, winner.tsquery)
      : false;
  const droppedMs = Math.round(performance.now() - droppedStartMs);

  const embedMs = narrow.embedMs + (widened?.embedMs ?? 0);
  const sqlMs = narrow.sqlMs + (widened?.sqlMs ?? 0) + linksMs + droppedMs;
  const latencyMs = Math.round(performance.now() - startMs);
  _emitSearchLatencyLog(hooks, {
    latencyMs,
    embedMs,
    sqlMs,
    query: params.query,
    embeddingUsed: winner.embeddingUsed,
    resultCount: winner.total,
    returned: winner.rows.length,

    relaxedFacets: relaxed ? facets.facetedTokens : [],
  });

  return {
    response: encodePublicSearchResponse(
      winner.rows,
      {
        totalGroups: winner.totalGroups,
        totalMatches: winner.total,
        matchingDocuments: winner.matchingDocuments,
        ...(winner.matchingDocumentsCapped === true ? { matchingDocumentsCapped: true } : {}),
        matchingJurisdictions: winner.matchingJurisdictions,
        sort: facets.sort,
        wordsTooCommon,
        coverageNotice,
      },
      params.offset,
      params.limit,
      relaxed ? facets.facetedTokens : [],
      links,
    ),
    latencyMs,
    embedMs,
    sqlMs,
  };
}
