export interface TokenBucket {
  tokens: number;
  readonly capacity: number;
  readonly refillRatePerMs: number;
  lastRefillMs: number;
}

export interface BucketLimit {

  readonly maxPerMinute: number;

  readonly burstSize: number;
}

export interface RateLimiterState {
  readonly buckets: Map<string, TokenBucket>;
}

export function createBucket(
  capacity: number,
  maxPerMinute: number,
  nowMs: number,
): TokenBucket {
  return {
    tokens: capacity,
    capacity,
    refillRatePerMs: maxPerMinute / 60000,
    lastRefillMs: nowMs,
  };
}

export function refillBucket(bucket: TokenBucket, nowMs: number): void {
  const elapsed = nowMs - bucket.lastRefillMs;
  if (elapsed <= 0) {
    return;
  }
  const newTokens = elapsed * bucket.refillRatePerMs;
  bucket.tokens = Math.min(bucket.capacity, bucket.tokens + newTokens);
  bucket.lastRefillMs = nowMs;
}

export function tryConsume(bucket: TokenBucket, nowMs: number): boolean {
  refillBucket(bucket, nowMs);
  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return true;
  }
  return false;
}

export function createRateLimiter(): RateLimiterState {
  return { buckets: new Map<string, TokenBucket>() };
}

export function rateLimitAcquire(
  state: RateLimiterState,
  key: string,
  limit: BucketLimit,
  nowMs: number,
): boolean {
  let bucket = state.buckets.get(key);
  if (bucket === undefined) {
    bucket = createBucket(limit.burstSize, limit.maxPerMinute, nowMs);
    state.buckets.set(key, bucket);
  }
  return tryConsume(bucket, nowMs);
}

export function rateLimitDelayMs(
  state: RateLimiterState,
  key: string,
  nowMs: number,
): number {
  const bucket = state.buckets.get(key);
  if (bucket === undefined) {
    return 0;
  }
  const elapsed = Math.max(0, nowMs - bucket.lastRefillMs);
  const tokens = Math.min(
    bucket.capacity,
    bucket.tokens + elapsed * bucket.refillRatePerMs,
  );
  if (tokens + TOKEN_EPSILON >= 1) {
    return 0;
  }
  return Math.ceil((1 - tokens - TOKEN_EPSILON) / bucket.refillRatePerMs);
}

const TOKEN_EPSILON = 1e-9;

export interface RateLimitClock {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

export const MIN_TOKEN_WAIT_MS = 1;

export async function rateLimitAcquireWaiting(
  state: RateLimiterState,
  key: string,
  limit: BucketLimit,
  clock: RateLimitClock,
): Promise<void> {
  while (!rateLimitAcquire(state, key, limit, clock.now())) {
    const delayMs = rateLimitDelayMs(state, key, clock.now());
    await clock.sleep(Math.max(delayMs, MIN_TOKEN_WAIT_MS));
  }
}
