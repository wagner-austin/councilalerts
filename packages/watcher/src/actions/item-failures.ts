import type { ParsedItem } from "../parsers/registry.js";
import type { ItemFailure, NoItemsHandled } from "./types/index.js";

export function itemFailure(item: ParsedItem, error: string, terminal: boolean): ItemFailure {
  return Object.freeze({ itemKey: item.key, itemTitle: item.title, error, terminal });
}

export function bodyFailure(title: string, error: string): ItemFailure {
  return Object.freeze({ itemKey: null, itemTitle: title, error, terminal: false });
}

const NO_KEYS: readonly string[] = Object.freeze([]);

export const NO_ITEMS_HANDLED: NoItemsHandled = Object.freeze({
  attempted: 0,
  succeeded: 0,
  jobIds: NO_KEYS,
  succeededItemKeys: NO_KEYS,
  terminallyFailedItemKeys: NO_KEYS,
  pendingItemKeys: NO_KEYS,
});
