const _TSQUERY_OPERATOR_PATTERN: RegExp = /[&|!():*<>'"]/g;
const _QUERY_PART_PATTERN: RegExp = /"([^"]*)"|(\S+)/g;

export function buildOrTsquery(query: string): string {
  return _sanitizeWords(query).join(" | ");
}

export function buildAndTsquery(query: string): string {
  const clauses: string[] = [];
  for (const match of query.matchAll(_QUERY_PART_PATTERN)) {
    const quoted = match[1];
    if (quoted !== undefined) {
      const words = _sanitizeWords(quoted);
      if (words.length === 1 && words[0] !== undefined) {
        clauses.push(words[0]);
      } else if (words.length > 1) {
        clauses.push(words.join(" <-> "));
      }
      continue;
    }
    const bare = match[2];
    if (bare !== undefined) {
      clauses.push(..._sanitizeWords(bare));
    }
  }
  return clauses.join(" & ");
}

function _sanitizeWords(raw: string): readonly string[] {
  const cleaned: string[] = [];
  for (const token of raw.split(/\s+/)) {
    if (token.length === 0) continue;
    const sanitized = token.replace(_TSQUERY_OPERATOR_PATTERN, "");
    if (sanitized.length === 0) continue;
    cleaned.push(`'${sanitized}'`);
  }
  return cleaned;
}
