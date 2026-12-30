export * from "./category-labels.js";
export * from "./dates.js";
export * from "./document-category-slug.js";
export * from "./document-titles.js";
export * from "./error-format.js";
export * from "./fts.js";
export * from "./public-portal-jurisdictions.js";
export * from "./public-portal-kinds.js";
export * from "./site-origin.js";

export type LogFn = (...args: readonly unknown[]) => void;

export interface PaginatedQueryResult<T> {
  readonly rows: readonly T[];
  readonly total: number;
}

export interface DecodeOk<T> {
  readonly ok: true;
  readonly value: T;
}

export interface DecodeErr {
  readonly ok: false;
  readonly error: string;
}
