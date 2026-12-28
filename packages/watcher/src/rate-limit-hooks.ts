import { realSleep } from "@councilalerts/shared";

export interface RateLimitIOHooks {

  readonly now: () => number;

  readonly sleep: (ms: number) => Promise<void>;
}

export function createDefaultRateLimitIOHooks(): RateLimitIOHooks {
  return {
    now: Date.now,
    sleep: realSleep,
  };
}

let rateLimitIOHooks: RateLimitIOHooks = createDefaultRateLimitIOHooks();

export function setRateLimitIOHooks(h: RateLimitIOHooks): void {
  rateLimitIOHooks = h;
}

export function getRateLimitIOHooks(): RateLimitIOHooks {
  return rateLimitIOHooks;
}

export function resetRateLimitIOHooks(): void {
  rateLimitIOHooks = createDefaultRateLimitIOHooks();
}
