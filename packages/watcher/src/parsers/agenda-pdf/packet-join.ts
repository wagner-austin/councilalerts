import { requireIndex, requireMatchGroup } from "@councilalerts/shared";

import { isProceduralEntry } from "./entries.js";
import { fillGaps, MIN_SHARED_WORDS, sharesIdentifier } from "./packet-gaps.js";
import { normaliseNumber } from "@councilalerts/civic-sources";

const BOOKMARK_NUMBER =
  /^\s*(?:[Ii][Tt](?:[Ee][Mm]|[Mm][Ee])\s+)?((?:\d{1,3}[A-Za-z]?|[A-Za-z])(?:\.(?:\d{1,3}|[a-z]))*)\.?(?=\s|[-–·:]|$)\s*(?:[-–·:]\s*)?(?:\d{3,6}\s*:\s*)?/;

const PRINTOUT_LEAD = /^\s*Printout:\s*\d{3,6}\s*:\s*/;

const GLUED_NUMBER = /^\s*(?:[Ii][Tt](?:[Ee][Mm]|[Mm][Ee])\s+)?\d{1,3}[-–][A-Za-z]/;

const LETTER = /[a-z]/;

export const MIN_TITLE_PREFIX = 16;

const COMMON_WORDS: ReadonlySet<string> = new Set(["with", "from", "that", "this", "city", "council"]);

const HYPHENATED_RUN = /[a-z0-9]+(?:[-–][a-z0-9]+)*/g;

const IDENTIFIER = /^(?=[a-z]*\d)(?=\d*[a-z])(?=(?:[a-z]*\d){3})[a-z0-9]{5,}$/;

const BILL_NUMBER = /^(?:sb|ab|hb|aca|sca|acr|scr)\d{1,4}$/;

export function identifiersOf(printed: string): ReadonlySet<string> {
  const runs = printed.toLowerCase().match(HYPHENATED_RUN) ?? [];
  return new Set(
    runs.map((run) => run.replace(/[-–]/g, "")).filter((run) => IDENTIFIER.test(run) || BILL_NUMBER.test(run)),
  );
}

export interface ItemKey {

  readonly numbers: ReadonlySet<string>;

  readonly unique: ReadonlySet<string>;
  readonly title: string;
  readonly words: ReadonlySet<string>;

  readonly identifiers: ReadonlySet<string>;

  readonly listsReport: boolean;
}

export interface BookmarkTitle {

  readonly number: string;

  readonly glued: boolean;

  readonly rest: string;

  readonly heading: string;

  readonly whole: string;

  readonly wholeHeading: string;

  readonly identifiers: ReadonlySet<string>;
}

export interface BookmarkKey extends BookmarkTitle {
  readonly words: ReadonlySet<string>;
}

export function normalise(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function splitBookmarkTitle(printed: string): BookmarkTitle {
  const title = printed.replace(PRINTOUT_LEAD, "");
  const match = BOOKMARK_NUMBER.exec(title);
  const start = match === null ? 0 : match[0].length;
  const firstLine = requireIndex(title.slice(start).trimStart().split(/[\r\n]/), 0, "bookmark title lines");
  return {
    number: match === null ? "" : normaliseNumber(requireMatchGroup(match, 1)),
    glued: match !== null && GLUED_NUMBER.test(title),
    rest: normalise(title.slice(start)),
    heading: normalise(firstLine),
    whole: normalise(title),
    wholeHeading: normalise(`${title.slice(0, start)} ${firstLine}`),
    identifiers: identifiersOf(title),
  };
}

export function tellingWords(text: string): ReadonlySet<string> {
  return new Set(text.split(" ").filter((word) => /^[a-z]{4,}$/.test(word) && !COMMON_WORDS.has(word)));
}

function wordsWithoutNumbers(text: string): readonly string[] {
  return text.split(" ").filter((word) => word !== "" && !/\d/.test(word));
}

function opensTitle(bookmark: string, title: string): boolean {
  const marks = wordsWithoutNumbers(bookmark);
  const words = wordsWithoutNumbers(title);
  return (
    bookmark.split(" ").length <= title.split(" ").length &&
    marks.length > 0 &&
    marks.length <= words.length &&
    marks.every((mark, index) => {
      const word = requireIndex(words, index, "item title words");
      return index === marks.length - 1 ? word.startsWith(mark) : mark === word;
    })
  );
}

function sharedOpening(bookmark: string, title: string): number {
  const marks = wordsWithoutNumbers(bookmark);
  const words = wordsWithoutNumbers(title);
  const opening = marks.filter((_, index) => marks.slice(0, index + 1).every((mark, at) => mark === words[at]));
  return tellingWords(opening.join(" ")).size;
}

const NAMED = 10_000;

function nameStrength(bookmark: BookmarkKey, item: ItemKey, byWords: boolean): number {
  const shared = [...bookmark.words].filter((word) => item.words.has(word)).length;
  const numbered = bookmark.number !== "" && item.numbers.size > 0;
  if (numbered && !LETTER.test(bookmark.rest)) {
    return 0;
  }
  const opening = [bookmark.rest, bookmark.heading].find(
    (text) => wordsWithoutNumbers(text).join(" ").length >= MIN_TITLE_PREFIX && opensTitle(text, item.title),
  );
  if (numbered && item.numbers.has(bookmark.number)) {
    if (item.unique.has(bookmark.number) && opening !== undefined) {
      return (item.words.size + 1) * NAMED;
    }
    const owned = item.unique.has(bookmark.number) && (shared > 0 || !bookmark.glued);
    const named = owned || sharesIdentifier(item, bookmark) ? shared + 1 : shared;
    return named * NAMED;
  }
  if (opening !== undefined) {
    return tellingWords(opening).size * NAMED;
  }
  return !numbered &&
    byWords &&
    shared >= MIN_SHARED_WORDS &&
    (shared * 2 >= bookmark.words.size || sharedOpening(bookmark.rest, item.title) >= MIN_SHARED_WORDS)
    ? shared
    : 0;
}

const DIGIT_NUMBER = /^\d{1,3}(?:\.\d{1,3})*$/;

function asJoined(bookmark: BookmarkKey, numbers: ReadonlySet<string>, holding: ReadonlySet<string>): BookmarkKey {
  if (bookmark.number === "" || numbers.has(bookmark.number) || (numbers.size === 0 && DIGIT_NUMBER.test(bookmark.number))) {
    return bookmark;
  }
  const part = SUB_PART_NUMBER.exec(bookmark.number);
  if (part !== null && holding.has(requireMatchGroup(part, 1))) {
    return { ...bookmark, number: requireMatchGroup(part, 1) };
  }
  return {
    ...bookmark,
    number: "",
    rest: bookmark.whole,
    heading: bookmark.wholeHeading,
    words: tellingWords(bookmark.whole),
  };
}

const SUB_PART_NUMBER = /^(\d{1,3})[a-z]$/;

export function joinItems(
  items: readonly ItemKey[],
  keys: readonly BookmarkKey[],
  byWords: ReadonlySet<number>,
): ReadonlyMap<number, number> {
  const numbers = new Set(items.flatMap((item) => [...item.numbers]));
  const holding = new Set(
    items.filter((item) => item.listsReport || !isProceduralEntry(item.title)).flatMap((item) => [...item.numbers]),
  );
  const bookmarks = keys.map((key) => asJoined(key, numbers, holding));
  const rows = items.length + 1;
  const cols = bookmarks.length + 1;

  const best = new Array<number>(rows * cols).fill(0);
  const at = (i: number, j: number): number => requireIndex(best, i * cols + j, "packet join");
  const strength = (i: number, j: number): number =>
    nameStrength(requireIndex(bookmarks, j, "packet bookmarks"), requireIndex(items, i, "packet items"), byWords.has(j));
  for (let i = items.length - 1; i >= 0; i -= 1) {
    for (let j = bookmarks.length - 1; j >= 0; j -= 1) {
      const pair = strength(i, j);
      best[i * cols + j] = Math.max(at(i + 1, j), at(i, j + 1), pair > 0 ? at(i + 1, j + 1) + pair : 0);
    }
  }
  const joined = new Map<number, number>();
  let i = 0;
  let j = 0;
  while (i < items.length && j < bookmarks.length) {
    const pair = strength(i, j);
    if (pair > 0 && at(i, j) === at(i + 1, j + 1) + pair) {
      joined.set(i, j);
      i += 1;
      j += 1;
    } else if (at(i, j) === at(i + 1, j)) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return fillGaps(items, bookmarks, byWords, joined);
}
