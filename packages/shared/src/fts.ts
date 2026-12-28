const _TSQUERY_OPERATOR_PATTERN: RegExp = /[&|!():*<>']/g;

export function buildOrTsquery(query: string): string {
  return _buildTsquery(query, " | ");
}

export function buildAndTsquery(query: string): string {
  return _buildTsquery(query, " & ");
}

function _buildTsquery(query: string, joiner: string): string {
  const tokens = query.split(/\s+/);
  const cleaned: string[] = [];
  for (const raw of tokens) {
    if (raw.length === 0) continue;
    const sanitized = raw.replace(_TSQUERY_OPERATOR_PATTERN, "");
    if (sanitized.length === 0) continue;
    cleaned.push(`'${sanitized}'`);
  }
  return cleaned.join(joiner);
}
