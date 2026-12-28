import type { PageSpan, ParsedAgendaItem } from "@councilalerts/civic-sources";
import type {
  MtgAgendaItem,
} from "../../types/mtg-agenda-item.js";
import type {
  MtgAttachment,
} from "../../types/mtg-attachment.js";

export function _withOccurrenceKey<T>(
  entries: readonly T[],
  toBaseKey: (entry: T) => string,
): readonly { readonly entry: T; readonly key: string }[] {
  const seen = new Map<string, number>();
  const out: { readonly entry: T; readonly key: string }[] = [];
  for (const entry of entries) {
    const baseKey = toBaseKey(entry);
    const occurrence = seen.get(baseKey) ?? 0;
    seen.set(baseKey, occurrence + 1);
    out.push(Object.freeze({ entry, key: `${baseKey} ${String(occurrence)}` }));
  }
  return Object.freeze(out);
}

export interface _ParsedPlacement {
  readonly item: ParsedAgendaItem;
  readonly position: number;
}

export interface _StoredItem {
  readonly item: MtgAgendaItem;
  readonly attachments: readonly MtgAttachment[];
}

export function _matchAgendaItems(
  parsed: readonly _ParsedPlacement[],
  stored: readonly _StoredItem[],
): ReadonlyMap<number, _StoredItem> {
  const titled = (number: string, title: string): string => JSON.stringify([number, title]);
  const matches = new Map<number, _StoredItem>();
  const taken = new Set<number>();
  const byTitle = new Map<string, _StoredItem>();
  for (const pair of _withOccurrenceKey(stored, (entry) => titled(entry.item.number, entry.item.title))) {
    byTitle.set(pair.key, pair.entry);
  }
  for (const pair of _withOccurrenceKey(parsed, (entry) => titled(entry.item.number, entry.item.title))) {
    const match = byTitle.get(pair.key);
    if (match !== undefined) {
      matches.set(pair.entry.position, match);
      taken.add(match.item.id);
    }
  }
  const byNumber = new Map<string, _StoredItem>();
  for (const pair of _withOccurrenceKey(stored.filter((entry) => !taken.has(entry.item.id)), (entry) => entry.item.number)) {
    byNumber.set(pair.key, pair.entry);
  }
  for (const pair of _withOccurrenceKey(parsed.filter((entry) => !matches.has(entry.position)), (entry) => entry.item.number)) {
    const match = byNumber.get(pair.key);
    if (match !== undefined) {
      matches.set(pair.entry.position, match);
    }
  }
  return matches;
}

export function _agendaItemFieldsEqual(
  parsed: ParsedAgendaItem,
  position: number,
  db: MtgAgendaItem,
): boolean {
  return (
    position === db.position &&
    parsed.number === db.number &&
    parsed.title === db.title &&
    parsed.section === db.section &&
    parsed.action === db.action &&
    parsed.description === db.description
  );
}

export function _attachmentFieldsEqual(
  parsed: ParsedAgendaItem["attachments"][number],
  db: MtgAttachment,
): boolean {
  return (
    parsed.url === db.url &&
    parsed.title === db.title &&
    parsed.attachmentType === db.attachmentType &&
    parsed.content === db.content &&
    _pageSpansEqual(parsed.pages, db.pages)
  );
}

export function _pageSpansEqual(parsed: PageSpan | null, db: PageSpan | null): boolean {
  if (parsed === null || db === null) {
    return parsed === db;
  }
  return parsed.first === db.first && parsed.last === db.last;
}

export interface _MutableCounts {
  itemsInserted: number;
  itemsUpdated: number;
  itemsDeleted: number;
  attachmentsInserted: number;
  attachmentsUpdated: number;
  attachmentsDeleted: number;
}

