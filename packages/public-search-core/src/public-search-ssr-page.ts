import { PublicSearchSort } from "./archive-types.js";
import { PORTAL_NAME } from "@councilalerts/shared";

import { SSR_STYLES, escapeHtml, renderMeetingGroup } from "./public-search-ssr.js";
import type { PublicSearchResponseJson } from "./public-search-types/hits.js";

const _MAX_DISPLAY_QUERY_LENGTH: number = 120;

function truncateForDisplay(raw: string): string {
  if (raw.length <= _MAX_DISPLAY_QUERY_LENGTH) return raw;
  return `${raw.slice(0, _MAX_DISPLAY_QUERY_LENGTH - 1)}…`;
}

function renderRelaxedNotice(relaxedFacets: readonly string[]): string {
  if (relaxedFacets.length === 0) return "";
  const quoted = relaxedFacets
    .map((term) => `&ldquo;${escapeHtml(term)}&rdquo;`)
    .join(", ");
  const wasWere = relaxedFacets.length === 1 ? "was" : "were";
  return (
    '<p class="relaxed-notice">No documents matched when ' +
    `${quoted} ${wasWere} used as a filter, so ${wasWere === "was" ? "it was" : "they were"} ` +
    "searched as ordinary words instead. These results answer that " +
    "wider question.</p>"
  );
}

export function resultsCountLine(
  response: PublicSearchResponseJson,
  subject: string,
): string {
  const matched = response.matchingDocuments;
  const capped = response.matchingDocumentsCapped === true;
  const plural = matched === 1 && !capped ? "" : "s";
  const line = `${matched.toLocaleString("en-US")}${capped ? "+" : ""} matching document${plural} for ${subject}`;
  if (matched <= response.totalMatches) {
    return line;
  }
  const which = response.sort === PublicSearchSort.Date ? "newest" : "most relevant";
  return `${line}; the ${response.totalMatches.toLocaleString("en-US")} ${which} are listed`;
}

export interface PageShellParts {

  readonly title: string;

  readonly description: string;

  readonly query: string;

  readonly main: string;
  readonly siteOrigin: string;
}

export function renderPageShell(parts: PageShellParts): string {
  const safeDisplayQuery = escapeHtml(truncateForDisplay(parts.query));

  const canonicalHref = `${parts.siteOrigin}/ai?q=${encodeURIComponent(parts.query)}`;
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    `  <title>${parts.title} &mdash; ${PORTAL_NAME}</title>`,
    `  <meta name="description" content="${parts.description}">`,
    '  <meta name="robots" content="noindex">',
    `  <link rel="canonical" href="${escapeHtml(canonicalHref)}">`,
    `  <style>${SSR_STYLES}</style>`,
    "</head>",
    "<body>",
    "  <header>",
    `    <h1><a href="/">${PORTAL_NAME}</a></h1>`,
    '    <form class="search-box" action="/" method="get">',
    `      <input type="text" name="q" value="${safeDisplayQuery}" placeholder="Search documents...">`,
    '      <button type="submit">Search</button>',
    "    </form>",
    "  </header>",
    "  <main>",
    parts.main,
    "  </main>",
    "  <footer class=\"footer\">",
    "    JSON: <a href=\"/api/search?q=" + encodeURIComponent(parts.query) + "\">/api/search</a>",
    "    &middot; <a href=\"/llms.txt\">llms.txt</a>",
    "    &middot; <a href=\"/api/docs\">API docs</a>",
    "    &middot; <a href=\"/\">Interactive search</a>",
    "  </footer>",
    "</body>",
    "</html>",
  ].join("\n");
}

export function renderSearchResultsHtml(
  query: string,
  response: PublicSearchResponseJson,
  siteOrigin: string,
): string {
  const safeDisplayQuery = escapeHtml(truncateForDisplay(query));

  const subject =
    query.length === 0
      ? "the selected filters"
      : `&ldquo;${safeDisplayQuery}&rdquo;`;
  const title = query.length === 0 ? "Browse" : `Search: ${safeDisplayQuery}`;

  const noResults = response.wordsTooCommon
    ? `No results for ${subject}: every word is too common to search on. Try more specific words.`
    : `No results found for ${subject}.`;
  const resultsBody =
    response.groups.length === 0
      ? `<div class="no-results">${noResults}</div>`
      : response.groups.map(renderMeetingGroup).join("\n");
  const relaxedNotice = renderRelaxedNotice(response.relaxedFacets);
  return renderPageShell({
    siteOrigin,
    title,
    description: `Search results for ${subject} across Orange County public meeting documents.`,
    query,
    main: [
      `    <p class="results-meta">${resultsCountLine(response, subject)}</p>`,
      `    ${relaxedNotice}`,
      response.coverageNotice === null ? "" : `    <p class="coverage-notice">${escapeHtml(response.coverageNotice)}</p>`,
      `    ${resultsBody}`,
    ].join("\n"),
  });
}
