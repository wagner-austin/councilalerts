import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { PublicPoolSearchResult } from "../../src/archive-types.js";
import type { PublicSearchReads } from "../../src/reads.js";
import type { PublicSearchDeadline } from "../../src/public-search/deadline.js";
import type { CallRecord } from "./_harness.js";

import {
  handlePublicSearch,
} from "../../src/public-search.js";
import {
  startPublicSearchDeadline,
} from "../../src/public-search/deadline.js";
import {
  PublicSearchTimeoutError,
  publicSearchTimeoutMessage,
} from "../../src/public-search/timeout.js";
import {
  buildFakeHooks,
  makeSearchHit,
  productionDeadline,
  searchParams,
  zeroWhenFaceted,
} from "./_harness.js";

function searchEndingAfterDeadline(answer: (call: CallRecord) => PublicPoolSearchResult): {
  readonly hooks: PublicSearchReads<string>;
  readonly deadline: PublicSearchDeadline;
  readonly calls: readonly CallRecord[];
  readonly linkCalls: readonly (readonly string[])[];
} {
  const live = productionDeadline();
  const expired = startPublicSearchDeadline(0);
  let remaining = live.remainingMs;
  const fixture = buildFakeHooks({ searchResponder: (call) => {
    remaining = expired.remainingMs;
    return answer(call);
  } });
  return {
    hooks: fixture.hooks,
    deadline: { ...live, remainingMs: () => remaining() },
    calls: fixture.calls,
    linkCalls: fixture.linkCalls,
  };
}

function thrownBy(call: () => number): unknown {
  let thrown: unknown;
  try {
    call();
  } catch (err: unknown) {
    thrown = err;
  }
  return thrown;
}

describe("startPublicSearchDeadline", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts with the whole budget left", () => {
    const beforeStartMs = performance.now();
    const deadline = startPublicSearchDeadline(20_000);
    const remainingMs = deadline.remainingMs();
    const statementTimeoutMs = deadline.statementTimeoutMs();
    const afterReadsMs = performance.now();

    const leastLeftMs = Math.floor(20_000 - (afterReadsMs - beforeStartMs));
    expect(deadline.budgetMs).toBe(20_000);
    expect(remainingMs).toBeLessThanOrEqual(20_000);
    expect(remainingMs).toBeGreaterThanOrEqual(leastLeftMs);
    expect(statementTimeoutMs).toBeLessThanOrEqual(remainingMs);
    expect(statementTimeoutMs).toBeGreaterThanOrEqual(leastLeftMs);
  });

  it("counts real time against the budget", () => {
    vi.useFakeTimers();
    const deadline = startPublicSearchDeadline(20_000);
    const afterStartMs = performance.now();

    vi.advanceTimersByTime(60);

    const beforeReadMs = performance.now();
    const remainingMs = deadline.remainingMs();
    expect(remainingMs).toBeLessThanOrEqual(Math.floor(20_000 - (beforeReadMs - afterStartMs)));
    expect(remainingMs).toBeLessThanOrEqual(20_000 - 50);
  });

  it("refuses a stage once the budget is spent, naming the whole budget", () => {
    vi.useFakeTimers();
    const deadline = startPublicSearchDeadline(20);

    vi.advanceTimersByTime(40);

    const thrown = thrownBy(deadline.remainingMs);
    if (!(thrown instanceof PublicSearchTimeoutError)) {
      throw new Error("expected a PublicSearchTimeoutError");
    }
    expect(thrown.budgetMs).toBe(20);
    expect(thrown.message).toBe(publicSearchTimeoutMessage(20));
  });

  it("gives a statement 1 ms, never 0, once the budget is spent", () => {
    vi.useFakeTimers();
    const deadline = startPublicSearchDeadline(20);

    vi.advanceTimersByTime(40);

    expect(deadline.statementTimeoutMs()).toBe(1);
  });
});

describe("PublicSearchDeadline.within", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("settles with the work when it finishes inside the budget", async () => {
    const deadline = startPublicSearchDeadline(1_000);

    await expect(deadline.within(Promise.resolve("answered"))).resolves.toBe("answered");
  });

  it("rejects with the work's own error when it fails inside the budget", async () => {
    const deadline = startPublicSearchDeadline(1_000);

    await expect(
      deadline.within(Promise.reject(new Error("copy unreachable"))),
    ).rejects.toThrow("copy unreachable");
  });

  it("answers the timeout when the work outlives the budget", async () => {
    vi.useFakeTimers();
    const deadline = startPublicSearchDeadline(30);
    let workFinished = false;
    let resolveWork: ((value: string) => void) | undefined;
    const slow = new Promise<string>((resolve) => {
      resolveWork = resolve;
    }).then((value) => {
      workFinished = true;
      return value;
    });

    const outcome = deadline.within(slow);
    const assertion = expect(outcome).rejects.toBeInstanceOf(PublicSearchTimeoutError);
    await vi.advanceTimersByTimeAsync(30);
    await assertion;
    expect(workFinished).toBe(false);
    resolveWork?.("too late");
    await Promise.resolve();
  });

  it("observes a rejection the work delivers after the budget ran out", async () => {
    vi.useFakeTimers();
    const deadline = startPublicSearchDeadline(20);
    let rejectLate: ((err: Error) => void) | undefined;
    const late = new Promise<string>((_resolve, reject) => {
      rejectLate = reject;
    });

    const outcome = deadline.within(late);
    const assertion = expect(outcome).rejects.toBeInstanceOf(PublicSearchTimeoutError);
    await vi.advanceTimersByTimeAsync(20);
    await assertion;
    rejectLate?.(new Error("statement failed after the reader was answered"));
    await Promise.resolve();
  });
});

describe("handlePublicSearch within its deadline", () => {
  it("answers the timeout when the statement runs past the budget, and starts no retry", async () => {
    const { hooks, calls, linkCalls, deadline } = searchEndingAfterDeadline(zeroWhenFaceted);

    await expect(
      handlePublicSearch(hooks, deadline, searchParams({ query: "video" })),
    ).rejects.toBeInstanceOf(PublicSearchTimeoutError);

    expect(calls).toHaveLength(1);
    expect(linkCalls).toHaveLength(0);
  });

  it("reads no category links for a page found after the budget ran out", async () => {
    const { hooks, calls, linkCalls, deadline } = searchEndingAfterDeadline(() => ({
      rows: [makeSearchHit()], total: 1, totalGroups: 1, matchingDocuments: 1, matchingJurisdictions: 1,
    }));

    await expect(
      handlePublicSearch(hooks, deadline, searchParams({ query: "sober living" })),
    ).rejects.toBeInstanceOf(PublicSearchTimeoutError);

    expect(calls).toHaveLength(1);
    expect(linkCalls).toHaveLength(0);
  });
});
