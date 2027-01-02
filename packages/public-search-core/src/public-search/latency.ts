import type { PublicSearchReads } from "../reads.js";

const _SLOW_SEARCH_MS: number = 500;

interface _SearchLatencyFields {
  readonly latencyMs: number;
  readonly sqlMs: number;
  readonly resultCount: number;
  readonly returned: number;
}

export function _emitSearchLatencyLog<Pool>(
  hooks: PublicSearchReads<Pool>,
  fields: _SearchLatencyFields,
): void {
  hooks.log(
    JSON.stringify({
      event: "public_search",
      latency_ms: fields.latencyMs,
      sql_ms: fields.sqlMs,
      result_count: fields.resultCount,
      returned: fields.returned,
    }),
  );
  if (fields.latencyMs > _SLOW_SEARCH_MS) {
    hooks.log(
      JSON.stringify({
        event: "slow_public_search",
        latency_ms: fields.latencyMs,
      }),
    );
  }
}

interface _SearchTimeoutFields {
  readonly latencyMs: number;
  readonly budgetMs: number;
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
    }),
  );
}
