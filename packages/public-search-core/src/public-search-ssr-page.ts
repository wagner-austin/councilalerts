import { html, raw } from "hono/html";
import { PublicSearchSort } from "./archive-types.js";
import { PORTAL_NAME } from "@councilalerts/shared";
import { SSR_STYLES, escapeHtml, renderMeetingGroup } from "./public-search-ssr.js";
import type { PublicSearchResponseJson } from "./public-search-types/hits.js";

const _MAX_DISPLAY_QUERY_LENGTH: number = 120;

function truncateForDisplay(rawQuery: string): string {
  return rawQuery.length <= _MAX_DISPLAY_QUERY_LENGTH
    ? rawQuery
    : `${rawQuery.slice(0, _MAX_DISPLAY_QUERY_LENGTH - 1)}…`;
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
  if (response.sort === PublicSearchSort.Relevance) {
    if (capped) {
      return `${line} (ranked from the newest candidates)`;
    }
    if (matched > response.totalMatches) {
      return `${line}; the ${response.totalMatches.toLocaleString("en-US")} most relevant among the newest matches are listed`;
    }
    return line;
  }
  if (matched <= response.totalMatches) {
    return line;
  }
  return `${line}; the ${response.totalMatches.toLocaleString("en-US")} newest are listed`;
}

export interface PageShellParts {
  readonly title: string;
  readonly description: string;
  readonly query: string;
  readonly main: string;
  readonly siteOrigin: string;
}

export function renderPageShell(parts: PageShellParts): string {
  const displayQuery = truncateForDisplay(parts.query);
  const canonicalHref = `${parts.siteOrigin}/ai?q=${encodeURIComponent(parts.query)}`;
  return String(html`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${raw(parts.title)} &mdash; ${PORTAL_NAME}</title>
  <meta name="description" content="${raw(parts.description)}">
  <meta name="robots" content="noindex">
  <link rel="canonical" href="${canonicalHref}">
  <style>${raw(SSR_STYLES)}</style>
</head>
<body>
  <header>
    <h1><a href="/">${PORTAL_NAME}</a></h1>
    <form class="search-box" action="/" method="get">
      <input type="text" name="q" value="${displayQuery}" placeholder="Search documents...">
      <button type="submit">Search</button>
    </form>
  </header>
  <main>
${raw(parts.main)}
  </main>
  <footer class="footer">
    JSON: <a href="/api/search?q=${encodeURIComponent(parts.query)}">/api/search</a>
    &middot; <a href="/llms.txt">llms.txt</a>
    &middot; <a href="/api/docs">API docs</a>
    &middot; <a href="/">Interactive search</a>
  </footer>
</body>
</html>`);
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
  return renderPageShell({
    siteOrigin,
    title,
    description: `Search results for ${subject} across Orange County public meeting documents.`,
    query,
    main: [
      `    <p class="results-meta">${resultsCountLine(response, subject)}</p>`,
      `    ${renderRelaxedNotice(response.relaxedFacets)}`,
      response.coverageNotice === null ? "" : `    <p class="coverage-notice">${escapeHtml(response.coverageNotice)}</p>`,
      `    ${resultsBody}`,
    ].join("\n"),
  });
}
