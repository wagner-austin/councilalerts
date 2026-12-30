import {
  BODY_TO_PATTERN,
  DOC_TYPE_TO_PATTERN,
  JURISDICTION_ALIASES,
  JURISDICTION_PHRASE_ALIASES,
  MAX_BODY_WORDS,
  MAX_JURISDICTION_WORDS,
  TWO_WORD_DOC_TYPE,
} from "./vocabulary.js";

export function tokenize(raw: string): readonly string[] {
  const out: string[] = [];
  const pattern = /"[^"]*"|\S+/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    out.push(match[0]);
  }
  return out;
}

export function extractTokenFacets(
  tokens: readonly string[],
): {
  readonly categoryPattern: string | undefined;
  readonly remainingTokens: readonly string[];
  readonly consumed: string | undefined;
} {
  let categoryPattern: string | undefined;
  let consumed: string | undefined;
  const remainder: string[] = [];
  let skipNext = false;

  for (const [i, tok] of tokens.entries()) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    const peek = tokens.at(i + 1);
    if (peek !== undefined) {
      const pair = `${tok} ${peek}`;
      const twoWordDoc = TWO_WORD_DOC_TYPE.get(pair);
      if (twoWordDoc !== undefined && categoryPattern === undefined) {
        categoryPattern = twoWordDoc;
        consumed = pair;
        skipNext = true;
        continue;
      }
    }
    const docPattern = DOC_TYPE_TO_PATTERN.get(tok);
    if (docPattern !== undefined && categoryPattern === undefined) {
      categoryPattern = docPattern;
      consumed = tok;
      continue;
    }
    remainder.push(tok);
  }
  return {
    categoryPattern,
    remainingTokens: remainder,
    consumed,
  };
}

export function extractBodyPattern(
  tokens: readonly string[],
): {
  readonly bodyPattern: string | undefined;
  readonly remaining: readonly string[];
  readonly consumed: string | undefined;
} {
  const upper = Math.min(MAX_BODY_WORDS, tokens.length);
  for (let windowSize = upper; windowSize >= 1; windowSize--) {
    for (let start = 0; start <= tokens.length - windowSize; start++) {
      const candidate = tokens
        .slice(start, start + windowSize)
        .join(" ");
      const pattern = BODY_TO_PATTERN.get(candidate);
      if (pattern !== undefined) {
        return {
          bodyPattern: pattern,
          remaining: [
            ...tokens.slice(0, start),
            ...tokens.slice(start + windowSize),
          ],
          consumed: candidate,
        };
      }
    }
  }
  return { bodyPattern: undefined, remaining: tokens, consumed: undefined };
}

export function extractJurisdictionPhrase(
  tokens: readonly string[],
): {
  readonly jurisdiction: string | undefined;
  readonly remaining: readonly string[];
  readonly consumed: string | undefined;
} {
  const upper = Math.min(MAX_JURISDICTION_WORDS, tokens.length);
  for (let windowSize = upper; windowSize >= 1; windowSize--) {
    for (let start = 0; start <= tokens.length - windowSize; start++) {
      const candidate = tokens
        .slice(start, start + windowSize)
        .join(" ");
      const phraseSlug = JURISDICTION_PHRASE_ALIASES.get(candidate);

      const fallbackSlug = windowSize === 1
        ? JURISDICTION_ALIASES.get(candidate)
        : undefined;
      const slug = phraseSlug ?? fallbackSlug;
      if (slug !== undefined) {
        return {
          jurisdiction: slug,
          remaining: [
            ...tokens.slice(0, start),
            ...tokens.slice(start + windowSize),
          ],
          consumed: candidate,
        };
      }
    }
  }
  return {
    jurisdiction: undefined,
    remaining: tokens,
    consumed: undefined,
  };
}

