import { isRecord, parseJsonbObject, requireString } from "@councilalerts/shared";

export interface WatcherAction {
  readonly type: string;
  readonly config: Record<string, unknown>;
}

export function decodeWatcherAction(
  raw: unknown,
  field: string,
): WatcherAction {
  if (!isRecord(raw)) {
    throw new Error(`${field} must be an object`);
  }
  return {
    type: requireString(raw["type"], `${field}.type`),
    config: parseJsonbObject(raw["config"]),
  };
}

export function decodeWatcherActions(
  raw: unknown,
  field: string,
): readonly WatcherAction[] {
  if (!Array.isArray(raw)) {
    throw new Error(`${field} must be an array`);
  }
  const result: WatcherAction[] = [];
  for (let i = 0; i < raw.length; i++) {
    result.push(decodeWatcherAction(raw[i], `${field}[${String(i)}]`));
  }
  return result;
}
