export enum OnBaseDropId {
  Today = 1,
  ThisWeek = 2,
  ThisMonth = 3,
  ThisYear = 4,
  CustomRange = 11,
}

export interface OnBaseSearchParams {

  readonly dropid: OnBaseDropId;

  readonly mtids: readonly number[];

  readonly dropsv: string;

  readonly dropev: string;

  readonly keywords?: string;
}

export const SEARCH_LIMIT_REGEX = /Search Limit has been reached/i;
