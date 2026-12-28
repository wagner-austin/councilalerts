import {
  createRateLimiter,
  rateLimitAcquireWaiting,
} from "@councilalerts/shared";
import type {
  BucketLimit,
  RateLimiterState,
} from "@councilalerts/shared";

import { getRateLimitIOHooks } from "./rate-limit-hooks.js";

export interface OutboundRateLimitConfig {

  readonly defaultMaxPerMinute: number;

  readonly defaultBurstSize: number;
}

export function decodeOutboundRateLimitConfig(
  getEnv: (key: string) => string | undefined,
): OutboundRateLimitConfig | undefined {
  const rawMax = getEnv("WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE");
  const rawBurst = getEnv("WATCHER_OUTBOUND_DEFAULT_BURST_SIZE");
  if (rawMax === undefined && rawBurst === undefined) {
    return undefined;
  }
  if (rawMax === undefined || rawBurst === undefined) {
    throw new Error(
      "WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE and " +
        "WATCHER_OUTBOUND_DEFAULT_BURST_SIZE must both be set or " +
        "both be unset",
    );
  }
  const maxPerMinute = Number(rawMax);
  if (!Number.isFinite(maxPerMinute) || maxPerMinute <= 0) {
    throw new Error(
      "WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE must be a positive " +
        `number, got "${rawMax}"`,
    );
  }
  const burstSize = Number(rawBurst);
  if (!Number.isFinite(burstSize) || burstSize <= 0) {
    throw new Error(
      "WATCHER_OUTBOUND_DEFAULT_BURST_SIZE must be a positive " +
        `number, got "${rawBurst}"`,
    );
  }
  return {
    defaultMaxPerMinute: maxPerMinute,
    defaultBurstSize: burstSize,
  };
}

interface ActiveOutboundLimiter {

  readonly state: RateLimiterState;

  readonly config: OutboundRateLimitConfig;
}

let activeLimiter: ActiveOutboundLimiter | undefined;

export function initOutboundRateLimiter(
  config: OutboundRateLimitConfig,
): void {
  activeLimiter = { state: createRateLimiter(), config };
}

export function getActiveOutboundLimiter():
  | ActiveOutboundLimiter
  | undefined {
  return activeLimiter;
}

export function resetOutboundRateLimiter(): void {
  activeLimiter = undefined;
}

const INTERNAL_HOST_EXEMPTIONS: ReadonlySet<string> = new Set([
  "doc-extract-api",
  "transcriber-api",
  "archive-api",
  "web-scraper",
  "document-vault",
  "embed-api",
]);

const PUBLISHED_HOST_LIMITS: ReadonlyMap<string, BucketLimit> = new Map([
  ["api.agendalink.app", { maxPerMinute: 30, burstSize: 1 }],
  ["portal.laserfiche.com", { maxPerMinute: 60, burstSize: 1 }],
  ["www.lagunawoods.gov", { maxPerMinute: 20, burstSize: 1 }],
]);

interface SharedDomainLimit {
  readonly suffix: string;
  readonly limit: BucketLimit;
}

const SHARED_DOMAIN_LIMITS: readonly SharedDomainLimit[] = [
  { suffix: "legistar.com", limit: { maxPerMinute: 60, burstSize: 1 } },
];

function resolveBucket(
  url: URL,
  config: OutboundRateLimitConfig,
): { readonly key: string; readonly limit: BucketLimit } {
  const hostname = url.hostname;
  for (const entry of SHARED_DOMAIN_LIMITS) {
    if (hostname === entry.suffix || hostname.endsWith(`.${entry.suffix}`)) {
      return { key: entry.suffix, limit: entry.limit };
    }
  }
  const published = PUBLISHED_HOST_LIMITS.get(hostname);
  return {
    key: url.host,
    limit: published ?? {
      maxPerMinute: config.defaultMaxPerMinute,
      burstSize: config.defaultBurstSize,
    },
  };
}

export async function acquireOutboundToken(url: URL): Promise<void> {
  const limiter = activeLimiter;
  if (limiter === undefined) {
    return;
  }
  if (INTERNAL_HOST_EXEMPTIONS.has(url.hostname)) {
    return;
  }
  const { key, limit } = resolveBucket(url, limiter.config);
  await rateLimitAcquireWaiting(limiter.state, key, limit, getRateLimitIOHooks());
}
