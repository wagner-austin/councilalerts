import { isStatementTimeoutFailure } from "../archive-types.js";

import { escapeHtml } from "../public-search-ssr.js";
import { renderPageShell } from "../public-search-ssr-page.js";

export const PUBLIC_SEARCH_TIMEOUT_CODE: string = "PUBLIC_SEARCH_TIMEOUT";

export const PUBLIC_SEARCH_TIMEOUT_STATUS: number = 503;

export function publicSearchTimeoutMessage(budgetMs: number): string {
  return (
    `This search took longer than ${String(Math.round(budgetMs / 1000))} seconds ` +
    "and was stopped before it finished. Fewer or more specific words usually help."
  );
}

export class PublicSearchTimeoutError extends Error {
  readonly code: string = PUBLIC_SEARCH_TIMEOUT_CODE;
  readonly budgetMs: number;

  constructor(budgetMs: number) {
    super(publicSearchTimeoutMessage(budgetMs));
    this.name = "PublicSearchTimeoutError";
    this.budgetMs = budgetMs;
  }
}

export function encodePublicSearchTimeout(error: PublicSearchTimeoutError): {
  readonly error: string;
  readonly message: string;
  readonly budgetMs: number;
} {
  return { error: error.code, message: error.message, budgetMs: error.budgetMs };
}

export function renderSearchTimeoutHtml(
  query: string,
  error: PublicSearchTimeoutError,
  siteOrigin: string,
): string {
  return renderPageShell({
    siteOrigin,
    title: "Search timed out",
    description: "This search took longer than its time budget and was stopped before it finished.",
    query,
    main: `    <p class="results-meta">${escapeHtml(error.message)}</p>`,
  });
}

export function throwPublicSearchFailure(failure: string, budgetMs: number): never {
  if (isStatementTimeoutFailure(failure)) {
    throw new PublicSearchTimeoutError(budgetMs);
  }
  throw new Error(failure);
}
