import type { RegisteredBody } from "./types/body.js";
import type { RegisteredWatcherSeed } from "./types/shapes.js";

export interface WatcherConfigSnapshot {
  readonly tenantId: string;
  readonly name: string;
  readonly sourceType: string;
  readonly sourceConfig: Readonly<Record<string, unknown>>;
  readonly pollIntervalMinutes: number;
  readonly actions: readonly WatcherActionSnapshot[];
  readonly bootstrapMaxAgeDays: number | null;
  readonly dispatchMaxPerRun: number | null;
}

export interface WatcherActionSnapshot {
  readonly type: string;
  readonly config: Readonly<Record<string, unknown>>;
}

export function flattenRegistryByWatcherName(
  bodies: readonly RegisteredBody[],
): Map<string, RegisteredWatcherSeed> {
  const out = new Map<string, RegisteredWatcherSeed>();
  for (const body of bodies) {
    for (const source of body.meetingSources ?? []) {
      if (out.has(source.watcherName)) {
        throw new Error(
          `duplicate watcherName in registry: ${source.watcherName}`,
        );
      }
      out.set(source.watcherName, source);
    }
    for (const seed of body.documentSources ?? []) {
      if (out.has(seed.watcherName)) {
        throw new Error(
          `duplicate watcherName in registry: ${seed.watcherName}`,
        );
      }
      out.set(seed.watcherName, seed);
    }
  }
  return out;
}

export function canonicalizeJson(value: unknown): string {
  if (value === null || value === undefined) return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalizeJson(v)).join(",")}]`;
  }
  if (typeof value === "object") {
    const entries: ReadonlyArray<readonly [string, unknown]> =
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
    const parts = entries.map(
      ([k, v]) => `${JSON.stringify(k)}:${canonicalizeJson(v)}`,
    );
    return `{${parts.join(",")}}`;
  }
  return JSON.stringify(value);
}
