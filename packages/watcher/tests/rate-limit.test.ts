import { describe, it, expect, beforeEach } from "vitest";
import {
  decodeOutboundRateLimitConfig,
  initOutboundRateLimiter,
  getActiveOutboundLimiter,
  resetOutboundRateLimiter,
  acquireOutboundToken,
} from "../src/rate-limit.js";
import type { OutboundRateLimitConfig } from "../src/rate-limit.js";
import { setRateLimitIOHooks } from "../src/rate-limit-hooks.js";

const START_MS = 10_000;

let fakeNow = 0;

interface PendingTimer {
  readonly at: number;
  readonly resolve: () => void;
}

let timers: PendingTimer[] = [];

let sleeps: number[] = [];

beforeEach(() => {
  fakeNow = START_MS;
  timers = [];
  sleeps = [];
  setRateLimitIOHooks({
    now: (): number => fakeNow,
    sleep: (ms: number): Promise<void> => {
      sleeps.push(ms);
      return new Promise<void>((resolve) => {
        timers.push({ at: fakeNow + ms, resolve });
      });
    },
  });
});

function flushContinuations(): Promise<void> {
  return new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

async function settle<T>(pending: Promise<T>): Promise<T> {
  let done = false;
  const tracked = pending.finally(() => {
    done = true;
  });
  await flushContinuations();
  while (!done) {
    timers.sort((a, b) => a.at - b.at);
    const next = timers.shift();
    if (next === undefined) {
      throw new Error("settle: pending with no timer queued");
    }
    fakeNow = Math.max(fakeNow, next.at);
    next.resolve();
    await flushContinuations();
  }
  return tracked;
}

async function acquireAt(url: URL): Promise<number> {
  await acquireOutboundToken(url);
  return fakeNow;
}

async function acquireSequentially(url: URL, n: number): Promise<number[]> {
  const granted: number[] = [];
  for (let i = 0; i < n; i++) {
    granted.push(await acquireAt(url));
  }
  return granted;
}

function makeConfig(): OutboundRateLimitConfig {
  return { defaultMaxPerMinute: 60, defaultBurstSize: 5 };
}

function extUrl(hostname: string): URL {
  return new URL(`https://${hostname}/agenda.html`);
}

function internalUrl(hostname: string): URL {
  return new URL(`http://${hostname}:8000/jobs/9f3c`);
}

function envFromMap(
  vars: Readonly<Record<string, string>>,
): (key: string) => string | undefined {
  return (key: string): string | undefined => vars[key];
}

describe("decodeOutboundRateLimitConfig", () => {
  it("returns undefined when neither env var is set", () => {
    expect(decodeOutboundRateLimitConfig(envFromMap({}))).toBeUndefined();
  });

  it("decodes both vars when both are set", () => {
    const config = decodeOutboundRateLimitConfig(
      envFromMap({
        WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "120",
        WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "10",
      }),
    );
    expect(config).toEqual({ defaultMaxPerMinute: 120, defaultBurstSize: 10 });
  });

  it("rejects partial config when only max-per-minute is set", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({ WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "60" }),
      ),
    ).toThrow(/both be set or both be unset/);
  });

  it("rejects partial config when only burst-size is set", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({ WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "10" }),
      ),
    ).toThrow(/both be set or both be unset/);
  });

  it("rejects non-numeric max-per-minute", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({
          WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "not-a-number",
          WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "10",
        }),
      ),
    ).toThrow(
      'WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE must be a positive number, got "not-a-number"',
    );
  });

  it("rejects zero max-per-minute", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({
          WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "0",
          WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "10",
        }),
      ),
    ).toThrow(
      'WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE must be a positive number, got "0"',
    );
  });

  it("rejects negative max-per-minute", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({
          WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "-5",
          WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "10",
        }),
      ),
    ).toThrow(
      'WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE must be a positive number, got "-5"',
    );
  });

  it("rejects non-numeric burst-size", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({
          WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "60",
          WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "ten",
        }),
      ),
    ).toThrow(
      'WATCHER_OUTBOUND_DEFAULT_BURST_SIZE must be a positive number, got "ten"',
    );
  });

  it("rejects zero burst-size", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({
          WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "60",
          WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "0",
        }),
      ),
    ).toThrow(
      'WATCHER_OUTBOUND_DEFAULT_BURST_SIZE must be a positive number, got "0"',
    );
  });

  it("rejects negative burst-size", () => {
    expect(() =>
      decodeOutboundRateLimitConfig(
        envFromMap({
          WATCHER_OUTBOUND_DEFAULT_MAX_PER_MINUTE: "60",
          WATCHER_OUTBOUND_DEFAULT_BURST_SIZE: "-1",
        }),
      ),
    ).toThrow(
      'WATCHER_OUTBOUND_DEFAULT_BURST_SIZE must be a positive number, got "-1"',
    );
  });
});

describe("initOutboundRateLimiter", () => {
  it("creates an active limiter pair from the watcher config", () => {
    expect(getActiveOutboundLimiter()).toBeUndefined();
    const config = makeConfig();
    initOutboundRateLimiter(config);
    const active = getActiveOutboundLimiter();
    expect(active?.config).toBe(config);
    expect(active?.state.buckets.size).toBe(0);
  });

  it("replaces any prior limiter on re-init", async () => {
    initOutboundRateLimiter(makeConfig());
    await acquireOutboundToken(extUrl("granicus.com"));
    const before = getActiveOutboundLimiter();
    initOutboundRateLimiter(makeConfig());
    const after = getActiveOutboundLimiter();
    expect(after).not.toBe(before);
    expect(after?.state.buckets.size).toBe(0);
  });
});

describe("resetOutboundRateLimiter", () => {
  it("clears the active limiter back to undefined", () => {
    initOutboundRateLimiter(makeConfig());
    resetOutboundRateLimiter();
    expect(getActiveOutboundLimiter()).toBeUndefined();
  });

  it("is idempotent when no limiter is active", () => {
    resetOutboundRateLimiter();
    resetOutboundRateLimiter();
    expect(getActiveOutboundLimiter()).toBeUndefined();
  });
});

describe("acquireOutboundToken", () => {
  it("resolves without waiting when no limiter is configured", async () => {
    const granted = await settle(acquireSequentially(extUrl("granicus.com"), 20));
    expect(granted).toEqual(Array.from({ length: 20 }, () => START_MS));
    expect(sleeps).toEqual([]);
  });

  it("grants the burst at once, then one token per refill interval", async () => {

    initOutboundRateLimiter(makeConfig());
    const granted = await settle(acquireSequentially(extUrl("granicus.com"), 8));
    expect(granted).toEqual([
      START_MS, START_MS, START_MS, START_MS, START_MS,
      START_MS + 1000, START_MS + 2000, START_MS + 3000,
    ]);
    expect(sleeps).toEqual([1000, 1000, 1000]);
  });

  it("holds a host to the limit it publishes, one request every two seconds on api.agendalink.app", async () => {

    initOutboundRateLimiter(makeConfig());
    const granted = await settle(acquireSequentially(new URL("https://api.agendalink.app/api/engage/agenda/x"), 4));
    expect(granted).toEqual([START_MS, START_MS + 2000, START_MS + 4000, START_MS + 6000]);
    expect(sleeps).toEqual([2000, 2000, 2000]);

    expect(await settle(acquireSequentially(extUrl("horizon.agendalink.app"), 5))).toEqual(
      Array.from({ length: 5 }, () => START_MS + 6000),
    );
  });

  it("holds www.lagunawoods.gov to one request every three seconds, the rate its Cloudflare wall admits", async () => {

    initOutboundRateLimiter(makeConfig());
    const granted = await settle(
      acquireSequentially(new URL("https://www.lagunawoods.gov/wp-content/uploads/2026/09/00-CC-Agenda-Only-09-16-2026.pdf"), 4),
    );
    expect(granted).toEqual([START_MS, START_MS + 3000, START_MS + 6000, START_MS + 9000]);
    expect(sleeps).toEqual([3000, 3000, 3000]);
  });

  it("holds portal.laserfiche.com to one request a second, under the rate one council's listing was answered at", async () => {

    initOutboundRateLimiter(makeConfig());
    const granted = await settle(
      acquireSequentially(new URL("https://portal.laserfiche.com/Portal/FolderListingService.aspx/GetFolderListing2"), 3),
    );
    expect(granted).toEqual([START_MS, START_MS + 1000, START_MS + 2000]);
    expect(sleeps).toEqual([1000, 1000]);
  });

  it("paces legistar.com and all *.legistar.com subdomains through one shared 60/min burst-1 bucket", async () => {

    initOutboundRateLimiter({ defaultMaxPerMinute: 720, defaultBurstSize: 50 });
    const urls = [
      new URL("https://webapi.legistar.com/v1/costamesa/matters/3226/texts/3491"),
      new URL("https://fullerton.legistar.com/MeetingDetail.aspx?LEGID=1058"),
      new URL("https://costamesa.legistar.com/MeetingDetail.aspx?LEGID=1312"),
      new URL("https://legistar.com/"),
    ];
    const granted = await settle(Promise.all(urls.map((url) => acquireAt(url))));
    expect([...granted].sort((a, b) => a - b)).toEqual([
      START_MS,
      START_MS + 1000,
      START_MS + 2000,
      START_MS + 3000,
    ]);
    expect([...(getActiveOutboundLimiter()?.state.buckets.keys() ?? [])]).toEqual(["legistar.com"]);

    const unrelated = await settle(acquireSequentially(extUrl("notlegistar.com"), 3));
    expect(unrelated).toEqual([START_MS + 3000, START_MS + 3000, START_MS + 3000]);
  });

  it("completes every concurrent walk to one host, spaced at the sustained rate", async () => {

    initOutboundRateLimiter(makeConfig());
    const url = extUrl("city.primegov.com");
    const granted = await settle(
      Promise.all(Array.from({ length: 8 }, () => acquireAt(url))),
    );
    expect([...granted].sort((a, b) => a - b)).toEqual([
      START_MS, START_MS, START_MS, START_MS, START_MS,
      START_MS + 1000, START_MS + 2000, START_MS + 3000,
    ]);
    const bucket = getActiveOutboundLimiter()?.state.buckets.get(url.host);
    expect(bucket?.tokens).toBeGreaterThanOrEqual(0);
  });

  it("isolates buckets per host, so a host that is waiting holds no other host", async () => {
    initOutboundRateLimiter(makeConfig());
    await settle(acquireSequentially(extUrl("granicus.com"), 5));
    const waiting = acquireAt(extUrl("granicus.com"));
    await flushContinuations();
    expect(sleeps).toEqual([1000]);
    expect(await acquireAt(extUrl("legistar.com"))).toBe(START_MS);
    expect(await settle(waiting)).toBe(START_MS + 1000);
  });

  it("refills based on the injected clock", async () => {
    initOutboundRateLimiter(makeConfig());
    await settle(acquireSequentially(extUrl("granicus.com"), 5));

    fakeNow += 2000;
    const granted = await settle(acquireSequentially(extUrl("granicus.com"), 3));
    expect(granted).toEqual([START_MS + 2000, START_MS + 2000, START_MS + 3000]);
    expect(sleeps).toEqual([1000]);
  });

  it("waits at least a millisecond when the delay rounds to zero but the token is not whole", async () => {

    initOutboundRateLimiter({ defaultMaxPerMinute: 60, defaultBurstSize: 1 });
    await acquireOutboundToken(extUrl("granicus.com"));
    fakeNow += 999.9999995;
    await settle(acquireOutboundToken(extUrl("granicus.com")));
    expect(sleeps).toEqual([1]);
  });

  it("exempts internal Docker-DNS hosts — doc-extract-api polling never waits even with the bucket exhausted", async () => {

    initOutboundRateLimiter(makeConfig());
    await settle(acquireSequentially(extUrl("granicus.com"), 5));
    const granted = await settle(acquireSequentially(internalUrl("doc-extract-api"), 100));
    expect(new Set(granted)).toEqual(new Set([START_MS]));
    expect(sleeps).toEqual([]);
  });

  it("exempts every internal Docker-DNS host — transcriber-api, archive-api, web-scraper, document-vault, embed-api", async () => {
    initOutboundRateLimiter(makeConfig());
    await settle(acquireSequentially(extUrl("granicus.com"), 5));
    for (const name of ["transcriber-api", "archive-api", "web-scraper", "document-vault", "embed-api"]) {
      await settle(acquireSequentially(internalUrl(name), 10));
    }
    expect(sleeps).toEqual([]);
    expect([...(getActiveOutboundLimiter()?.state.buckets.keys() ?? [])]).toEqual([
      "granicus.com",
    ]);
  });

  it("REGRESSION: exempts an internal peer whose URL carries an explicit port — url.host is 'doc-extract-api:8000' but the exemption keys on url.hostname", async () => {

    const url = internalUrl("doc-extract-api");

    expect([url.host, url.hostname]).toEqual([
      "doc-extract-api:8000",
      "doc-extract-api",
    ]);
    initOutboundRateLimiter(makeConfig());
    await settle(acquireSequentially(extUrl("granicus.com"), 5));
    await settle(acquireSequentially(url, 50));
    expect(sleeps).toEqual([]);

    const active = getActiveOutboundLimiter();
    if (active === undefined) {
      throw new Error("expected an active limiter");
    }
    expect([...active.state.buckets.keys()]).toEqual(["granicus.com"]);
  });

  it("buckets external hosts by url.host, so one origin on two ports gets two independent buckets", async () => {

    initOutboundRateLimiter(makeConfig());
    const onPort8080 = new URL("http://records.example.org:8080/a");
    await settle(acquireSequentially(onPort8080, 5));
    const waiting = acquireAt(onPort8080);
    await flushContinuations();
    expect(sleeps).toEqual([1000]);
    expect(await acquireAt(new URL("http://records.example.org:9090/a"))).toBe(START_MS);
    expect(await settle(waiting)).toBe(START_MS + 1000);
    expect([...(getActiveOutboundLimiter()?.state.buckets.keys() ?? [])]).toEqual([
      "records.example.org:8080",
      "records.example.org:9090",
    ]);
  });

  it("does NOT exempt hostnames that share a prefix but are not the exact internal name (e.g. doc-extract-api.example.com)", async () => {

    initOutboundRateLimiter(makeConfig());
    const granted = await settle(
      acquireSequentially(extUrl("doc-extract-api.example.com"), 6),
    );
    expect(granted[5]).toBe(START_MS + 1000);
    expect(sleeps).toEqual([1000]);
  });
});
