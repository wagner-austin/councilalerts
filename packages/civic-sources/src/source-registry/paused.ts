import type { WatcherConfigSnapshot } from "./db-sync.js";
import type { RegisteredBody } from "./types/body.js";

export interface PausedWatcher {
  readonly watcherName: string;
  readonly pausedOn: string;
  readonly basis: string;
}

export const PAUSED_WATCHERS: readonly PausedWatcher[] = Object.freeze([]);

export function withoutPausedWatchers(
  registry: readonly RegisteredBody[],
  paused: readonly PausedWatcher[],
): readonly RegisteredBody[] {
  const pausedNames = new Set(paused.map((entry) => entry.watcherName));
  return Object.freeze(
    registry.map((body): RegisteredBody => {
      const { meetingSources, documentSources, ...rest } = body;
      return Object.freeze({
        ...rest,
        ...(meetingSources === undefined
          ? {}
          : { meetingSources: meetingSources.filter((s) => !pausedNames.has(s.watcherName)) }),
        ...(documentSources === undefined
          ? {}
          : { documentSources: documentSources.filter((s) => !pausedNames.has(s.watcherName)) }),
      });
    }),
  );
}

export function findPausedWatcherViolations(
  paused: readonly PausedWatcher[],
  enabledRows: readonly WatcherConfigSnapshot[],
): readonly string[] {
  const byName = new Map(paused.map((entry) => [entry.watcherName, entry]));
  const violations: string[] = [];
  for (const row of enabledRows) {
    const entry = byName.get(row.name);
    if (entry === undefined) continue;
    violations.push(
      `paused watcher enabled: "${row.name}" is declared paused since ${entry.pausedOn}`,
    );
  }
  return Object.freeze(violations);
}
