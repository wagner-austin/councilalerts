import { CategorySlug, JURISDICTION_LABELS } from "@councilalerts/shared";
import { PUBLIC_PORTAL_CATEGORY_SLUGS } from "@councilalerts/public-portal";

export interface ParsedSearchQuery {

  readonly textForFts: string;

  readonly meetingDate: string | undefined;

  readonly categoryPattern: string | undefined;

  readonly jurisdiction: string | undefined;

  readonly bodyPattern: string | undefined;

  readonly facetedTokens: readonly string[];

  readonly sortByDate: boolean;
}

export const DOC_TYPE_VOCABULARY: ReadonlyArray<readonly [string, string]> = [
  ["agenda", "%.agenda"],
  ["agendas", "%.agenda"],
  ["minutes", "%.minutes"],
  ["transcript", "%.transcript"],
  ["transcripts", "%.transcript"],
  ["attachment", "%.attachment"],
  ["attachments", "%.attachment"],
  ["staff-report", "%.staff-report"],
  ["memo", "%.memo"],
  ["memos", "%.memo"],
  ["ordinance", "%.ordinance"],
  ["ordinances", "%.ordinance"],
  ["video", "%.video"],
  ["videos", "%.video"],
];

function isServableDocType(pattern: string): boolean {
  const suffix = pattern.slice(1);
  return PUBLIC_PORTAL_CATEGORY_SLUGS.some((slug) => slug.endsWith(suffix));
}

function retainServableDocTypes(
  entries: ReadonlyArray<readonly [string, string]>,
): ReadonlyMap<string, string> {
  const m = new Map<string, string>();
  for (const [typed, pattern] of entries) {
    if (isServableDocType(pattern)) m.set(typed, pattern);
  }
  return m;
}

export const DOC_TYPE_TO_PATTERN: ReadonlyMap<string, string> =
  retainServableDocTypes(DOC_TYPE_VOCABULARY);

export const TWO_WORD_DOC_TYPE: ReadonlyMap<string, string> = retainServableDocTypes([
  ["staff report", "%.staff-report"],
  ["staff reports", "%.staff-report"],
]);

function buildJurisdictionAliasMap(): ReadonlyMap<string, string> {
  const m = new Map<string, string>();
  for (const slug of Object.keys(JURISDICTION_LABELS)) {
    m.set(slug, slug);
  }

  m.set("ocsan", "oc-san");
  return m;
}

export const JURISDICTION_ALIASES: ReadonlyMap<string, string> =
  buildJurisdictionAliasMap();

export const JURISDICTION_PHRASE_ALIASES: ReadonlyMap<string, string> = new Map([
  ...Object.entries(JURISDICTION_LABELS)
    .filter(([, label]) => label.includes(" "))
    .map(([slug, label]): [string, string] => [label.toLowerCase(), slug]),

  ["irvine ranch water district", "irwd"],
  ["orange county sanitation district", "oc-san"],
  ["irvine unified school district", "iusd"],
  ["irvine unified", "iusd"],

  ["water district", "irwd"],
  ["sanitation district", "oc-san"],
]);

const BODY_PHRASE_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ["city council", "%.council.%"],
  ["school board", "%.board.%"],
  ["board of directors", "%.board.%"],
];

function buildBodyToPatternMap(): ReadonlyMap<string, string> {
  const m = new Map<string, string>();
  for (const slug of Object.values(CategorySlug)) {
    const firstDot = slug.indexOf(".");
    const secondDot = slug.indexOf(".", firstDot + 1);
    const body = slug.slice(firstDot + 1, secondDot);
    const slugSpaced = body.replaceAll("-", " ").toLowerCase();
    // Set is idempotent: cross-jurisdiction bodies (``council``
    // in irvine + gardengrove; ``board`` in five+ jurisdictions)
    // produce the same key + same pattern, so re-set is a no-op
    // semantically. We use ``.set`` unconditionally so the loop
    // body stays branch-free.
    m.set(slugSpaced, `%.${body}.%`);
  }
  // Layer in the hand-curated phrase aliases AFTER the
  // registry-derived entries. None of the alias keys collide
  // with a slug-spaced form (verified by the architecture test
  // that walks SOURCE_REGISTRY); the unconditional ``.set`` here
  // is the documented append.
  for (const [phrase, pattern] of BODY_PHRASE_ALIASES) {
    m.set(phrase, pattern);
  }
  return m;
}

export const BODY_TO_PATTERN: ReadonlyMap<string, string> = buildBodyToPatternMap();

function _computeMaxBodyWords(): number {
  let max = 1;
  for (const key of BODY_TO_PATTERN.keys()) {
    const count = key.split(" ").length;
    if (count > max) max = count;
  }
  return max;
}

export const MAX_BODY_WORDS: number = _computeMaxBodyWords();

function _computeMaxJurisdictionWords(): number {
  let max = 1;
  for (const key of JURISDICTION_PHRASE_ALIASES.keys()) {
    const count = key.split(" ").length;
    if (count > max) max = count;
  }
  return max;
}

export const MAX_JURISDICTION_WORDS: number = _computeMaxJurisdictionWords();

