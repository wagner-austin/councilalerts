export {
  isRecord,
  readString,
  readNumber,
  requireString,
  requireNumber,
} from "@councilalerts/shared";

export type {
  WatcherConfig,
  WatcherAction,
  WatcherRun,
  RawWatcherConfigRow,
  RawWatcherRunRow,
} from "@councilalerts/db";
export {
  decodeWatcherConfig,
  decodeWatcherActions,
  decodeWatcherRun,
} from "@councilalerts/db";

import type { WatcherConfig, WatcherRun, WatcherAction } from "@councilalerts/db";
import type { ParsedItem } from "./parsers/registry.js";

export function encodeWatcherAction(action: WatcherAction): string {
  return `${action.type} ${JSON.stringify(action.config)}`;
}

export function encodeWatcherConfig(config: WatcherConfig): string {
  const lines: string[] = [];
  lines.push(`${config.name} [${config.sourceType}]`);
  lines.push(`  ID: ${String(config.id)}`);
  lines.push(`  Enabled: ${String(config.enabled)}`);
  lines.push(`  Poll interval: ${String(config.pollIntervalMinutes)} minutes`);
  if (config.actions.length === 0) {
    lines.push(`  Actions: (none)`);
  } else {
    lines.push(`  Actions:`);
    for (const action of config.actions) {
      lines.push(`    - ${encodeWatcherAction(action)}`);
    }
  }
  lines.push(`  Created: ${config.createdAt.toISOString()}`);
  return lines.join("\n");
}

export function encodeWatcherRun(run: WatcherRun): string {
  const lines: string[] = [];
  lines.push(`[${run.ranAt.toISOString()}] ${run.status}`);

  lines.push(
    `  Found: ${String(run.itemsFound)}, ` +
      `Succeeded: ${String(run.itemsSucceeded)}, ` +
      `Terminally failed: ${String(run.itemsTerminallyFailed)}`,
  );
  if (run.itemsSkipped > 0) {

    lines.push(`  Skipped by bootstrap filters: ${String(run.itemsSkipped)}`);
  }
  if (run.itemsPending > 0) {

    lines.push(`  Pending in the extraction queue: ${String(run.itemsPending)}`);
  }
  if (run.targetedPlatformKeys !== null) {
    lines.push(`  Targeted platform keys: ${run.targetedPlatformKeys.join(", ")}`);
  }
  if (run.errorMessage.length > 0) {
    lines.push(`  Error: ${run.errorMessage}`);
  }
  return lines.join("\n");
}

export function encodeParsedItem(item: ParsedItem): string {
  const datePart = item.publishedAt.length > 0
    ? ` (${item.publishedAt})`
    : "";
  return `${item.title}${datePart}\n  ${item.url}`;
}
