import type { WatcherConfig } from "@councilalerts/db";
import type { WatcherClient } from "../hooks/index.js";

export interface SeenState {

  readonly seenKeys: ReadonlySet<string>;

  readonly isFirstPoll: boolean;
}

export async function readSeenState(watcher: WatcherConfig, client: WatcherClient): Promise<SeenState> {
  const seenKeys = await client.getSeenKeys({ watcherId: watcher.id });
  if (!seenKeys.ok) {
    throw new Error(`runWatcher(${watcher.name}): getSeenKeys failed: ${seenKeys.error}`);
  }
  const history = await client.hasSeenHistory({ watcherId: watcher.id });
  if (!history.ok) {
    throw new Error(`runWatcher(${watcher.name}): hasSeenHistory failed: ${history.error}`);
  }
  return { seenKeys: seenKeys.value, isFirstPoll: !history.value };
}
