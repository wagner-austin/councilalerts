export interface PageSpan {

  readonly first: number;

  readonly last: number;
}

export function requirePageSpan(first: number, last: number, field: string): PageSpan {
  if (!Number.isInteger(first) || !Number.isInteger(last)) {
    throw new Error(`${field} must span whole pages, got ${String(first)} to ${String(last)}`);
  }
  if (first < 1) {
    throw new Error(`${field} must start at page 1 or later, got ${String(first)}`);
  }
  if (last < first) {
    throw new Error(`${field} must end at or after its first page, got ${String(first)} to ${String(last)}`);
  }
  return Object.freeze({ first, last });
}

export function pageSpanSuffix(span: PageSpan | null): string {
  return span === null ? "" : `#pages=${String(span.first)}-${String(span.last)}`;
}
