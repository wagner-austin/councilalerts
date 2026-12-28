import { requireIndex } from "@councilalerts/shared";

import { isProceduralEntry } from "./entries.js";
import type { BookmarkKey, ItemKey } from "./packet-join.js";

export const MIN_SHARED_WORDS = 3;

const OPENS_ON_NUMBER = /^\d/;

const MIN_WHOLLY_HELD = 2;

const MIN_STEM = 5;

export function sameWord(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short === long || (short.length >= MIN_STEM && long.startsWith(short));
}

export function fillGaps(
  items: readonly ItemKey[],
  bookmarks: readonly BookmarkKey[],
  byWords: ReadonlySet<number>,
  joined: ReadonlyMap<number, number>,
): ReadonlyMap<number, number> {
  const filled = fillEachGap(items, bookmarks, byWords, joined);
  return filled.size === joined.size ? filled : fillGaps(items, bookmarks, byWords, filled);
}

function fillEachGap(
  items: readonly ItemKey[],
  bookmarks: readonly BookmarkKey[],
  byWords: ReadonlySet<number>,
  joined: ReadonlyMap<number, number>,
): ReadonlyMap<number, number> {
  const filled = new Map(joined);

  const bounds: readonly (readonly [number, number])[] = [[-1, -1], ...joined, [items.length, bookmarks.length]];
  bounds.slice(1).forEach(([itemAfter, markAfter], gap) => {
    const [itemBefore, markBefore] = requireIndex(bounds, gap, "packet join gaps");

    const gapItems = range(itemBefore + 1, itemAfter).filter((item) => {
      const key = requireIndex(items, item, "packet items");
      return key.listsReport || !isProceduralEntry(key.title);
    });
    const gapMarks = range(markBefore + 1, markAfter).filter((mark) => byWords.has(mark));
    const edge = gap === 0 || gap === bounds.length - 2;

    const spare = gapMarks.length < gapItems.length;

    const lone =
      !edge &&
      gapMarks.length === 1 &&
      gapItems.length === 1 &&
      !OPENS_ON_NUMBER.test(requireIndex(bookmarks, requireIndex(gapMarks, 0, "gap bookmarks"), "packet bookmarks").whole);    const sharedWords = (item: number, own: ReadonlySet<string>): number => {
      const words = [...requireIndex(items, item, "packet items").words];
      return [...own].filter((word) => words.some((other) => sameWord(word, other))).length;
    };
    const holds = (item: number, own: ReadonlySet<string>): boolean => own.size > 0 && sharedWords(item, own) === own.size;
    const shared = (item: number, mark: number): number => {
      const key = requireIndex(items, item, "packet items");
      const bookmark = requireIndex(bookmarks, mark, "packet bookmarks");
      const own = bookmark.words;
      const count = sharedWords(item, own);
      if (sharesIdentifier(key, bookmark)) {
        return count + MIN_SHARED_WORDS;
      }
      const half = count >= MIN_WHOLLY_HELD && count * 2 >= own.size;

      const soleHolder =
        own.size === 1 &&
        own.has(bookmark.whole) &&
        gapItems.length > 1 &&
        gapItems.filter((other) => holds(other, own)).length === 1;
      const wholly = holds(item, own) && (!edge || soleHolder);

      const soleSharer = !edge && count >= MIN_WHOLLY_HELD && gapItems.every((other) => other === item || sharedWords(other, own) === 0);
      if (lone) {
        return Math.max(count, 1);
      }
      return count >= MIN_SHARED_WORDS || half || wholly || soleSharer || (!edge && !spare && count >= 1) ? count : 0;
    };
    orderedPairs(gapItems, gapMarks, shared).forEach(([item, mark]) => filled.set(item, mark));
  });
  return new Map([...filled].sort(([a], [b]) => a - b));
}

export function sharesIdentifier(item: ItemKey, bookmark: BookmarkKey): boolean {
  return [...bookmark.identifiers].some((identifier) => item.identifiers.has(identifier));
}

function orderedPairs(
  gapItems: readonly number[],
  gapMarks: readonly number[],
  shared: (item: number, mark: number) => number,
): readonly (readonly [number, number])[] {
  const items = gapItems.length;
  const marks = gapMarks.length;
  if (marks === 0 || marks > items) {
    return [];
  }
  const weight = (i: number, k: number): number =>
    shared(requireIndex(gapItems, i, "gap items"), requireIndex(gapMarks, k, "gap bookmarks"));
  const cols = marks + 1;

  const best = new Array<number>((items + 1) * cols).fill(0);
  const at = (i: number, k: number): number => requireIndex(best, i * cols + k, "gap pairing");
  for (let i = items - 1; i >= 0; i -= 1) {
    for (let k = marks - 1; k >= 0; k -= 1) {
      const pair = weight(i, k);
      best[i * cols + k] = Math.max(pair > 0 ? at(i + 1, k + 1) + pair : 0, at(i + 1, k), at(i, k + 1));
    }
  }
  const pairs: (readonly [number, number])[] = [];
  let i = 0;
  let k = 0;
  while (i < items && k < marks) {
    const pair = weight(i, k);
    if (pair > 0 && at(i, k) === at(i + 1, k + 1) + pair) {
      pairs.push([requireIndex(gapItems, i, "gap items"), requireIndex(gapMarks, k, "gap bookmarks")]);
      i += 1;
      k += 1;
    } else if (at(i, k) === at(i + 1, k)) {
      i += 1;
    } else {
      k += 1;
    }
  }
  return pairs;
}

function range(from: number, to: number): readonly number[] {
  return Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);
}
