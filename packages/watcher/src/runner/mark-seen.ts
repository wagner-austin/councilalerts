import type { WatcherConfig } from "@councilalerts/db";
import type { WatcherClient } from "../hooks/index.js";

export async function _markSeenLoop<T>(
  client: WatcherClient,
  watcher: WatcherConfig,
  entities: readonly T[],
  resolvedKeys: readonly string[],
  project: (entity: T) => {
    readonly key: string;
    readonly title: string;
    readonly meetingId: number | null;
  },
): Promise<void> {
  const seenSet = new Set<string>(resolvedKeys);
  for (const entity of entities) {
    const projected = project(entity);
    if (!seenSet.has(projected.key)) {
      continue;
    }
    const markResult = await client.markSeen({
      watcherId: watcher.id,
      itemKey: projected.key,
      itemTitle: projected.title,
      meetingId: projected.meetingId,
    });
    if (!markResult.ok) {
      throw new Error(
        `runWatcher(${watcher.name}): markSeen failed for ${projected.key}: ${markResult.error}`,
      );
    }
  }
}

export async function _deferUnresolvedLoop<T>(
  client: WatcherClient,
  watcher: WatcherConfig,
  entities: readonly T[],
  handledKeys: readonly string[],
  project: (entity: T) => {
    readonly key: string;
    readonly title: string;
    readonly meetingId: number | null;
  },
): Promise<readonly string[]> {
  const handled = new Set<string>(handledKeys);
  const deferred: string[] = [];
  for (const entity of entities) {
    const projected = project(entity);
    if (handled.has(projected.key)) {
      continue;
    }
    handled.add(projected.key);
    const deferResult = await client.deferRetry({
      watcherId: watcher.id,
      itemKey: projected.key,
      itemTitle: projected.title,
      meetingId: projected.meetingId,
    });
    if (!deferResult.ok) {
      throw new Error(
        `runWatcher(${watcher.name}): deferRetry failed for ${projected.key}: ${deferResult.error}`,
      );
    }
    deferred.push(projected.key);
  }
  return Object.freeze(deferred);
}
