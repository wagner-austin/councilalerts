import type {
  PublicSearchReads,
} from "../reads.js";

const _SLOW_SEARCH_MS: number = 500;

interface _SearchLatencyFields {
  readonly latencyMs: number;
  readonly embedMs: number;
  readonly sqlMs: number;
  readonly query: string;
  readonly embeddingUsed: boolean;
  readonly resultCount: number;
  readonly returned: number;

  readonly relaxedFacets: readonly string[];
}

export function _emitSearchLatencyLog<Pool>(
  hooks: PublicSearchReads<Pool>,
  fields: _SearchLatencyFields,
): void {
  hooks.log(
    JSON.stringify({
      event: "public_search",
      latency_ms: fields.latencyMs,
      embed_ms: fields.embedMs,
      sql_ms: fields.sqlMs,
      query: fields.query,
      embedding_used: fields.embeddingUsed,
      result_count: fields.resultCount,
      returned: fields.returned,
      relaxed_facets: fields.relaxedFacets,
    }),
  );
  if (fields.latencyMs > _SLOW_SEARCH_MS) {
    hooks.log(
      JSON.stringify({
        event: "slow_public_search",
        latency_ms: fields.latencyMs,
        query: fields.query,
      }),
    );
  }
}

interface _SearchTimeoutFields {
  readonly latencyMs: number;
  readonly budgetMs: number;
  readonly query: string;
}

export function _emitSearchTimeoutLog<Pool>(
  hooks: PublicSearchReads<Pool>,
  fields: _SearchTimeoutFields,
): void {
  hooks.log(
    JSON.stringify({
      event: "public_search_timeout",
      latency_ms: fields.latencyMs,
      budget_ms: fields.budgetMs,
      query: fields.query,
    }),
  );
}
