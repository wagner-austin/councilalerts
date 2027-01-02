import { html, raw } from "hono/html";
import type {
  PublicFiledUnderJson,
  PublicSearchGroupJson,
  PublicSearchHitJson,
} from "./public-search-types/hits.js";
import type {
  PublicSearchMeetingJson,
} from "./public-search-types/groups.js";
import { transcriptNoticeForCategory } from "./transcript-notice.js";

export function escapeHtml(text: string): string {
  return String(html`${text}`);
}

export function renderSnippet(snippet: string): string {
  let out = escapeHtml(snippet)
    .replace(/&lt;&lt;/g, "\u0001MO\u0001")
    .replace(/&gt;&gt;/g, "\u0001MC\u0001");
  out = out.replace(/(https?:\/\/[^\s<>"'\)]+)/g, (match) => {
    const stripped = match.replace(/\u0001M[OC]\u0001/g, "");
    const trailingMatch = stripped.match(/[.,;:!?]+$/);
    const trailingPunct = trailingMatch !== null ? trailingMatch[0] : "";
    const bareUrl = stripped.slice(
      0,
      stripped.length - trailingPunct.length,
    );
    return (
      `<a href="${bareUrl}" target="_blank" rel="noopener">${bareUrl}</a>` +
      trailingPunct
    );
  });
  return out
    .replace(/\u0001MO\u0001/g, "<mark>")
    .replace(/\u0001MC\u0001/g, "</mark>");
}

const _MONTH_LABELS: readonly string[] = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatDate(iso: string | null): string {
  if (iso === null) return "";
  const firstDash = iso.indexOf("-");
  if (firstDash === -1) return iso;
  const lastDash = iso.lastIndexOf("-");
  if (lastDash === firstDash) return iso;
  const yearStr = iso.slice(0, firstDash);
  const monthStr = iso.slice(firstDash + 1, lastDash);
  const dayStr = iso.slice(lastDash + 1);
  if (yearStr.length === 0 || monthStr.length === 0 || dayStr.length === 0) return iso;
  const monthIdx = Number.parseInt(monthStr, 10) - 1;
  const day = Number.parseInt(dayStr, 10);
  if (!Number.isInteger(monthIdx) || !Number.isInteger(day)) return iso;
  const monthLabel = _MONTH_LABELS[monthIdx];
  if (monthLabel === undefined) return iso;
  return `${monthLabel}. ${String(day)}, ${yearStr}`;
}

export function timestampedSourceUrl(
  url: string,
  deepLinkSeconds: number | null,
): string {
  if (deepLinkSeconds === null) return url;
  const adjusted = Math.max(0, deepLinkSeconds - 4);
  if (adjusted <= 0) return url;
  const isYouTube =
    url.includes("youtube.com/watch") || url.includes("youtu.be/");
  if (!isYouTube) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}t=${String(adjusted)}s`;
}

export function renderMeetingGroup(group: PublicSearchGroupJson): string {
  const more = group.moreMatches === 0
    ? []
    : [String(html`  <p class="more-matches">${group.moreMatches} more match${group.moreMatches === 1 ? "" : "es"} in this meeting</p>`)];
  return [
    '<section class="meeting">',
    ...(group.meeting === null ? [] : renderMeetingHeader(group.meeting)),
    ...group.matches.map((hit) => renderResultArticle(hit, group.meeting)),
    ...more,
    "</section>",
  ].join("\n");
}

function renderMeetingHeader(meeting: PublicSearchMeetingJson): readonly string[] {
  const agenda = meeting.agendaUrl !== null && isPublicHttpLink(meeting.agendaUrl)
    ? html` &middot; <a class="result-source" href="${meeting.agendaUrl}" rel="noopener" target="_blank">Open agenda &#8599;</a>`
    : "";
  const video = meeting.videoUrl !== null && isPublicHttpLink(meeting.videoUrl)
    ? html` &middot; <a class="result-source" href="${meeting.videoUrl}" rel="noopener" target="_blank">Watch &#8599;</a>`
    : "";
  return [
    String(html`  <h2 class="meeting-title">${meeting.jurisdictionLabel} ${meeting.bodyLabel} &middot; ${meeting.meetingTypeLabel} &middot; ${formatDate(meeting.date)}</h2>`),
    String(html`  <p class="meeting-meta">${meeting.meetingName}${agenda}${video}</p>`),
  ];
}

function renderPlacement(hit: PublicSearchHitJson): string {
  const items = hit.items.map((item) =>
    item.number === null
      ? String(html`Item: ${item.title}`)
      : String(html`Item ${item.number} ${item.title}`),
  );
  const listed = hit.matchingPages.map(String).join(", ");
  const pages = hit.matchingPageCount === 0
    ? []
    : [`Matching page${hit.matchingPageCount === 1 ? "" : "s"} ${listed}` +
        (hit.matchingPageCount > hit.matchingPages.length ? ` (${String(hit.matchingPageCount)} in all)` : "")];
  const parts = [...items, ...pages];
  return parts.length === 0 ? "" : `  <p class="result-place">${parts.join(" &middot; ")}</p>`;
}

function renderOtherMeetings(hit: PublicSearchHitJson, meeting: PublicSearchMeetingJson | null): string {
  const others = hit.meetings.filter((link) => link.meetingId !== meeting?.meetingId);
  if (others.length === 0) return "";
  const named = others.map((link) => {
    const item = link.agendaItem === null
      ? ""
      : html`, item ${link.agendaItem.number ?? link.agendaItem.title}`;
    return String(html`${formatDate(link.date)} ${link.meetingName} (${link.role}${item})`);
  });
  return `  <p class="result-filed-under">Also in ${named.join("; ")}</p>`;
}

function renderResultArticle(hit: PublicSearchHitJson, meeting: PublicSearchMeetingJson | null): string {
  const dateLabel = formatDate(hit.meetingDate);
  const sourceHref = timestampedSourceUrl(hit.source, hit.deepLinkSeconds);
  const datePart = dateLabel.length > 0 ? html` · ${dateLabel}` : "";
  const sourceLink = isPublicHttpLink(sourceHref)
    ? html` &mdash; <a class="result-source" href="${sourceHref}" rel="noopener" target="_blank">Open source &#8599;</a>`
    : "";
  const agendaLink =
    hit.meetingAgendaUrl !== null && isPublicHttpLink(hit.meetingAgendaUrl) && hit.meetingAgendaUrl !== meeting?.agendaUrl
      ? html` &middot; <a class="result-source" href="${hit.meetingAgendaUrl}" rel="noopener" target="_blank">Open agenda &#8599;</a>`
      : "";
  const itemPart = hit.agendaItem === null ? "" : html` · Item ${hit.agendaItem}`;
  const heading = meeting === null
    ? html`  <h2 class="result-title" title="${hit.title}">${hit.heading}</h2>`
    : html`  <h3 class="result-title" title="${hit.title}">${hit.heading}</h3>`;
  const transcriptNotice = transcriptNoticeForCategory(hit.category);

  return [
    '<article class="result">',
    String(heading),
    '  <p class="result-meta">',
    String(html`    <strong>${hit.jurisdictionLabel}</strong>`),
    String(html` · ${hit.bodyLabel}`),
    String(html` · <span class="chip">${hit.docTypeLabel}</span>`),
    String(html`${datePart}${itemPart}`),
    ` · Page ${String(hit.pageNumber)}`,
    String(sourceLink),
    String(agendaLink),
    "  </p>",
    renderPlacement(hit),
    renderOtherMeetings(hit, meeting),
    renderAlsoFiledUnder(hit.alsoFiledUnder),
    ...(transcriptNotice === null
      ? []
      : [String(html`  <p class="transcript-notice">${transcriptNotice}</p>`)]),
    String(html`  <p class="result-snippet">${raw(renderSnippet(hit.snippet))}</p>`),
    "</article>",
  ].join("\n");
}

function renderAlsoFiledUnder(
  filedUnder: readonly PublicFiledUnderJson[],
): string {
  if (filedUnder.length === 0) return "";
  const labels = filedUnder
    .map((entry) => String(html`${entry.jurisdictionLabel} ${entry.bodyLabel} (${entry.docTypeLabel})`))
    .join(", ");
  return `  <p class="result-filed-under">Also filed under ${labels}</p>`;
}

function isPublicHttpLink(value: string): boolean {
  const parsed = URL.parse(value);
  return parsed !== null && (parsed.protocol === "http:" || parsed.protocol === "https:");
}

export const SSR_STYLES: string = [
  ":root {",
  "  --bg: #fafafa; --fg: #1a1a1a; --fg-muted: #555; --fg-dim: #777;",
  "  --card-bg: white; --card-border: #ddd; --chip-bg: #eee; --chip-fg: #444;",
  "  --accent: #1f6feb; --highlight: #ffe082;",
  "}",
  "@media (prefers-color-scheme: dark) {",
  "  :root {",
  "    --bg: #121212; --fg: #ececec; --fg-muted: #b8b8b8; --fg-dim: #8a8a8a;",
  "    --card-bg: #1d1d1d; --card-border: #2e2e2e; --chip-bg: #2a2a2a;",
  "    --chip-fg: #d4d4d4; --accent: #4a90ff; --highlight: #5c4a14;",
  "  }",
  "}",
  "* { margin: 0; padding: 0; box-sizing: border-box; }",
  "body {",
  "  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;",
  "  font-size: 16px; line-height: 1.5;",
  "  color: var(--fg); background: var(--bg);",
  "  padding: 2.5rem clamp(1rem, 4vw, 3rem); max-width: 1300px; margin: 0 auto;",
  "}",
  "header { margin-bottom: 1.75rem; }",
  "header h1 { font-size: 1.5rem; font-weight: 700; margin-bottom: 0.75rem; }",
  "header h1 a { color: var(--fg); text-decoration: none; }",
  ".search-box { display: flex; gap: 0.6rem; }",
  ".search-box input {",
  "  flex: 1; padding: 0.7rem 1rem; border: 1px solid var(--card-border);",
  "  border-radius: 8px; font-size: 1rem; background: var(--card-bg); color: var(--fg);",
  "}",
  ".search-box button {",
  "  background: var(--accent); color: white; border: 1px solid var(--accent);",
  "  padding: 0.7rem 1.3rem; border-radius: 8px; font-size: 1rem; font-weight: 500;",
  "  cursor: pointer;",
  "}",
  ".results-meta { color: var(--fg-muted); font-size: 0.95rem; margin-bottom: 1.25rem; }",
  ".meeting {",
  "  background: var(--card-bg); border: 1px solid var(--card-border);",
  "  border-radius: 10px; padding: 1.4rem 1.6rem; margin-bottom: 1rem;",
  "}",
  ".meeting-title { font-size: 1.25rem; font-weight: 700; margin-bottom: 0.3rem; }",
  ".meeting-meta { color: var(--fg-muted); font-size: 0.9rem; }",
  ".result { border-top: 1px solid var(--card-border); padding-top: 0.9rem; margin-top: 0.9rem; }",
  ".meeting > .result:first-child { border-top: none; padding-top: 0; margin-top: 0; }",
  ".result-title {",
  "  font-size: 1.15rem; font-weight: 600; margin-bottom: 0.4rem;",
  "  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;",
  "  line-clamp: 2; overflow: hidden;",
  "}",
  ".result-meta {",
  "  color: var(--fg-muted); font-size: 0.9rem; margin-bottom: 0.85rem;",
  "}",
  ".result-place { color: var(--fg); font-size: 0.9rem; margin-bottom: 0.5rem; }",
  ".chip {",
  "  background: var(--chip-bg); color: var(--chip-fg);",
  "  font-size: 0.72rem; font-weight: 700; text-transform: uppercase;",
  "  padding: 0.15rem 0.6rem; border-radius: 12px; letter-spacing: 0.06em;",
  "}",
  ".result-source { color: var(--accent); text-decoration: none; }",
  ".result-source:hover { text-decoration: underline; }",
  ".result-filed-under { color: var(--fg-muted); font-size: 0.85rem; margin-bottom: 0.85rem; }",
  ".transcript-notice {",
  "  border-left: 3px solid var(--accent); background: var(--bg);",
  "  padding: 0.6rem 0.85rem; margin: 0 0 0.85rem; border-radius: 0 6px 6px 0;",
  "  color: var(--fg-muted); font-size: 0.9rem; line-height: 1.5;",
  "}",
  ".result-snippet { color: var(--fg); line-height: 1.6; white-space: pre-wrap; }",
  ".result-snippet mark {",
  "  background: var(--highlight); color: var(--fg);",
  "  padding: 0 4px; border-radius: 3px; font-weight: 600;",
  "}",
  ".more-matches { color: var(--fg-muted); font-size: 0.9rem; margin-top: 0.9rem; }",
  ".no-results {",
  "  background: var(--card-bg); border: 1px solid var(--card-border);",
  "  border-radius: 10px; padding: 2rem; text-align: center; color: var(--fg-muted);",
  "}",
  ".relaxed-notice {",
  "  border-left: 3px solid var(--accent); background: var(--card-bg);",
  "  padding: 0.75rem 1rem; margin-bottom: 1.25rem; border-radius: 0 6px 6px 0;",
  "  color: var(--fg-muted); font-size: 0.9rem; line-height: 1.5;",
  "}",
  ".footer {",
  "  margin-top: 3rem; padding: 1.25rem 0; border-top: 1px solid var(--card-border);",
  "  color: var(--fg-dim); font-size: 0.85rem; text-align: center;",
  "}",
  ".footer a { color: var(--accent); text-decoration: none; }",
].join("\n");
