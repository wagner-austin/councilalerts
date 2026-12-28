import type { ParsedItem } from "../parsers/registry.js";
import type { ItemsActionFn } from "../actions/types/index.js";

export function intersectSucceededItemKeys(
  newItems: readonly ParsedItem[],
  actionResults: readonly Awaited<ReturnType<ItemsActionFn>>[],
): readonly string[] {
  if (actionResults.length === 0) {
    return Object.freeze(newItems.map((item) => item.key));
  }
  const succeededSets = actionResults.map(
    (result) => new Set<string>(result.succeededItemKeys),
  );
  const intersection: string[] = [];
  for (const item of newItems) {
    if (succeededSets.every((set) => set.has(item.key))) {
      intersection.push(item.key);
    }
  }
  return Object.freeze(intersection);
}

export function intersectResolvedItemKeys(
  newItems: readonly ParsedItem[],
  actionResults: readonly Awaited<ReturnType<ItemsActionFn>>[],
): readonly string[] {
  if (actionResults.length === 0) {
    return Object.freeze(newItems.map((item) => item.key));
  }
  const resolvedSets = actionResults.map((result) => {
    const set = new Set<string>(result.succeededItemKeys);
    for (const key of result.terminallyFailedItemKeys) {
      set.add(key);
    }
    return set;
  });
  const intersection: string[] = [];
  for (const item of newItems) {
    if (resolvedSets.every((set) => set.has(item.key))) {
      intersection.push(item.key);
    }
  }
  return Object.freeze(intersection);
}

const PARTITION_VIOLATION_KEY_LIMIT = 5;

function _sampleKeys(keys: readonly string[]): string {
  const sample = keys.slice(0, PARTITION_VIOLATION_KEY_LIMIT).join(", ");
  return keys.length > PARTITION_VIOLATION_KEY_LIMIT
    ? `${sample}, … (${String(keys.length)} total)`
    : sample;
}

export function assertExhaustiveItemPartition(
  watcherName: string,
  result: Awaited<ReturnType<ItemsActionFn>>,
  inputItems: readonly ParsedItem[],
): void {
  const inputKeys = new Set(inputItems.map((item) => item.key));
  const succeeded = new Set(result.succeededItemKeys);
  const terminal = new Set(result.terminallyFailedItemKeys);
  const pending = new Set(result.pendingItemKeys);

  const failureKeys = new Set(
    result.failures
      .map((f) => f.itemKey)
      .filter((key): key is string => key !== null),
  );

  const bodyScopedTerminal = result.failures.filter(
    (f) => f.itemKey === null && f.terminal,
  );
  if (bodyScopedTerminal.length > 0) {
    throw new Error(
      `runWatcher(${watcherName}): action "${result.type}" reported ${String(bodyScopedTerminal.length)} body-scoped failure(s) marked terminal; a failure that names no item cannot be recorded in terminallyFailedItemKeys: ${_sampleKeys(bodyScopedTerminal.map((f) => f.itemTitle))}`,
    );
  }

  const phantoms: string[] = [];
  for (const key of [...succeeded, ...terminal, ...pending, ...failureKeys]) {
    if (!inputKeys.has(key)) {
      phantoms.push(key);
    }
  }
  if (phantoms.length > 0) {
    throw new Error(
      `runWatcher(${watcherName}): action "${result.type}" reported keys that are not in its input (phantom keys): ${_sampleKeys(phantoms)}`,
    );
  }

  const overlap: string[] = [];
  for (const key of succeeded) {
    if (terminal.has(key)) {
      overlap.push(key);
    }
  }
  if (overlap.length > 0) {
    throw new Error(
      `runWatcher(${watcherName}): action "${result.type}" reported keys as BOTH succeeded and terminally failed: ${_sampleKeys(overlap)}`,
    );
  }

  const pendingOverlap: string[] = [];
  for (const key of pending) {
    if (succeeded.has(key) || terminal.has(key) || failureKeys.has(key)) {
      pendingOverlap.push(key);
    }
  }
  if (pendingOverlap.length > 0) {
    throw new Error(
      `runWatcher(${watcherName}): action "${result.type}" reported keys as pending AND as succeeded, terminally failed or failed: ${_sampleKeys(pendingOverlap)}`,
    );
  }

  const terminalWithoutEntry: string[] = [];
  for (const failure of result.failures) {
    const key = failure.itemKey;

    if (key !== null && failure.terminal && !terminal.has(key)) {
      terminalWithoutEntry.push(key);
    }
  }
  if (terminalWithoutEntry.length > 0) {
    throw new Error(
      `runWatcher(${watcherName}): action "${result.type}" has failures marked terminal whose keys are missing from terminallyFailedItemKeys: ${_sampleKeys(terminalWithoutEntry)}`,
    );
  }

  const unaccounted: string[] = [];
  for (const item of inputItems) {
    if (
      !succeeded.has(item.key) &&
      !terminal.has(item.key) &&
      !pending.has(item.key) &&
      !failureKeys.has(item.key)
    ) {
      unaccounted.push(item.key);
    }
  }
  if (unaccounted.length > 0) {
    throw new Error(
      `runWatcher(${watcherName}): action "${result.type}" left input items in NO arm (not succeeded, not terminally failed, not pending, no failure entry) — the silent-skip class: ${_sampleKeys(unaccounted)}`,
    );
  }
}

export function collectPendingItemKeys(
  newItems: readonly ParsedItem[],
  actionResults: readonly Awaited<ReturnType<ItemsActionFn>>[],
): readonly string[] {
  const pendingSets = actionResults.map(
    (result) => new Set<string>(result.pendingItemKeys),
  );

  const quietSets = actionResults.map(
    (result) => new Set<string>([...result.succeededItemKeys, ...result.pendingItemKeys]),
  );
  const held: string[] = [];
  for (const item of newItems) {
    const somePending = pendingSets.some((set) => set.has(item.key));
    const allQuiet = quietSets.every((set) => set.has(item.key));
    if (somePending && allQuiet) {
      held.push(item.key);
    }
  }
  return Object.freeze(held);
}
