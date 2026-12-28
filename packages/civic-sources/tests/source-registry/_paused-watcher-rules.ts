import { requireNullableCalendarDate } from "@councilalerts/shared";

import { flattenRegistryByWatcherName } from "../../src/source-registry/db-sync.js";
import type { PausedWatcher } from "../../src/source-registry/paused.js";
import type { RegisteredBody } from "../../src/source-registry/types/body.js";

const MINIMUM_BASIS_LENGTH = 40;

export function listPausedWatcherViolations(
  registry: readonly RegisteredBody[],
  paused: readonly PausedWatcher[],
): readonly string[] {
  const declared = flattenRegistryByWatcherName(registry);
  const seen = new Set<string>();
  const violations: string[] = [];
  for (const entry of paused) {
    const name = entry.watcherName;
    if (!declared.has(name)) {
      violations.push(`paused watcher "${name}" is not declared by any registry body`);
    }
    if (seen.has(name)) {
      violations.push(`paused watcher "${name}" is declared paused more than once`);
    }
    seen.add(name);
    requireNullableCalendarDate(entry.pausedOn, `paused watcher "${name}" pausedOn`);
    if (entry.basis.trim().length < MINIMUM_BASIS_LENGTH) {
      violations.push(
        `paused watcher "${name}" basis is shorter than ${String(MINIMUM_BASIS_LENGTH)} characters; ` +
          `say why it is paused and on whose word`,
      );
    }
  }
  return Object.freeze(violations);
}
