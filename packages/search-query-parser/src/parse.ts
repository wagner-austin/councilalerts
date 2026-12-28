import { SORT_HINT_STOPWORDS, extractDate } from "./dates.js";
import { extractBodyPattern, extractJurisdictionPhrase, extractTokenFacets, tokenize } from "./tokenize.js";
import type { ParsedSearchQuery } from "./vocabulary.js";

export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return Object.freeze({
      textForFts: "",
      meetingDate: undefined,
      categoryPattern: undefined,
      jurisdiction: undefined,
      bodyPattern: undefined,
      facetedTokens: Object.freeze([]),
      sortByDate: false,
    });
  }
  const date = extractDate(trimmed);
  const withoutDate =
    date === undefined
      ? trimmed
      : `${trimmed.slice(0, date.start)}${trimmed.slice(date.end)}`;
  const lowered = withoutDate.toLowerCase();
  const tokens = tokenize(lowered);
  const bodyResult = extractBodyPattern(tokens);
  const jurResult = extractJurisdictionPhrase(bodyResult.remaining);
  const tokenFacets = extractTokenFacets(jurResult.remaining);

  const ftsTokens = tokenFacets.remainingTokens.filter(
    (t) => !SORT_HINT_STOPWORDS.has(t),
  );
  const sortByDate = ftsTokens.length < tokenFacets.remainingTokens.length;

  const facetedTokens: string[] = [];
  for (const consumed of [
    bodyResult.consumed,
    jurResult.consumed,
    tokenFacets.consumed,
  ]) {
    if (consumed !== undefined) facetedTokens.push(consumed);
  }
  return Object.freeze({
    textForFts: ftsTokens.join(" "),
    meetingDate: date?.iso,
    categoryPattern: tokenFacets.categoryPattern,
    jurisdiction: jurResult.jurisdiction,
    bodyPattern: bodyResult.bodyPattern,
    facetedTokens: Object.freeze(facetedTokens),
    sortByDate,
  });
}
