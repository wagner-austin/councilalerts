import { describe, it, expect } from "vitest";
import { realSleep } from "@councilalerts/shared";
import {
  createDefaultRateLimitIOHooks,
  setRateLimitIOHooks,
  getRateLimitIOHooks,
  resetRateLimitIOHooks,
} from "../src/rate-limit-hooks.js";

function noSleep(): Promise<void> {
  return Promise.resolve();
}

describe("createDefaultRateLimitIOHooks", () => {
  it("returns hooks with Date.now as the clock source", () => {
    const hooks = createDefaultRateLimitIOHooks();
    const before = Date.now();
    const reading = hooks.now();
    const after = Date.now();
    expect(reading).toBeGreaterThanOrEqual(before);
    expect(reading).toBeLessThanOrEqual(after);
  });

  it("returns hooks whose sleep is @councilalerts/shared's real sleep", async () => {
    const hooks = createDefaultRateLimitIOHooks();
    expect(hooks.sleep).toBe(realSleep);
    const before = Date.now();
    await hooks.sleep(20);
    expect(Date.now() - before).toBeGreaterThanOrEqual(15);
  });
});

describe("setRateLimitIOHooks / getRateLimitIOHooks", () => {
  it("returns the installed hooks", () => {
    const fake = { now: (): number => 42, sleep: noSleep };
    setRateLimitIOHooks(fake);
    expect(getRateLimitIOHooks()).toBe(fake);
    expect(getRateLimitIOHooks().now()).toBe(42);
  });

  it("replaces the prior hooks on a second install", () => {
    setRateLimitIOHooks({ now: (): number => 1, sleep: noSleep });
    setRateLimitIOHooks({ now: (): number => 2, sleep: noSleep });
    expect(getRateLimitIOHooks().now()).toBe(2);
  });
});

describe("resetRateLimitIOHooks", () => {
  it("restores the production-default Date.now clock and real sleep", () => {
    setRateLimitIOHooks({ now: (): number => 0, sleep: noSleep });
    resetRateLimitIOHooks();
    const before = Date.now();
    const reading = getRateLimitIOHooks().now();
    const after = Date.now();
    expect(reading).toBeGreaterThanOrEqual(before);
    expect(reading).toBeLessThanOrEqual(after);
    expect(getRateLimitIOHooks().sleep).toBe(realSleep);
  });
});
