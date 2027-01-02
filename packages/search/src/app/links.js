import { BASE_PATH, LIMIT, state } from "./state.js";
import { escapeAttr, isHttpUrl, timestampedUrl } from "./format.js";
import { requestFilters } from "./filters.js";

export function hasAnyFilter(filters) {
    return filters.jurisdictions.length > 0 || filters.body.length > 0 ||
        filters.date.length > 0;
}

export function filterQueryString(filters) {
    var qs = "";
    if (filters.jurisdictions.length > 0) {
        qs += "&jurisdiction=" + filters.jurisdictions.map(encodeURIComponent).join(",");
    }
    if (filters.body) qs += "&body=" + encodeURIComponent(filters.body);
    if (filters.date) qs += "&date=" + encodeURIComponent(filters.date);
    if (filters.sort) qs += "&sort=" + encodeURIComponent(filters.sort);
    return qs;
}

export function searchHref(query, filters, offset) {
    var page = Math.floor(offset / LIMIT) + 1;
    var qs = "?q=" + encodeURIComponent(query) + filterQueryString(filters);
    if (page > 1) qs += "&p=" + String(page);
    return BASE_PATH + qs;
}

export function syncUrlToBase(opts) {
    if (typeof window.history === "undefined" || typeof window.history.pushState !== "function") {
        return;
    }
    if (window.location.pathname + window.location.search === BASE_PATH) {
        return;
    }
    var method = (opts && opts.replace) ? "replaceState" : "pushState";
    window.history[method]({}, "", BASE_PATH);
}

export function syncUrlForSearch(query, offset, opts) {
    if (typeof window.history === "undefined" || typeof window.history.pushState !== "function") {
        return;
    }
    var target = searchHref(query, requestFilters(), offset);
    if (window.location.pathname + window.location.search === target) {
        return;
    }
    var method = (opts && opts.replace) ? "replaceState" : "pushState";
    window.history[method]({ q: query, offset: offset }, "", target);
}

export function dividerSpan() {
    return '<span class="meta-divider">&middot;</span>';
}

export function sourceButton(url, deepLinkSeconds, firstPageTimestamp) {
    if (!isHttpUrl(url)) return "";
    var finalUrl = timestampedUrl(url, deepLinkSeconds, firstPageTimestamp || "");
    return '<a href="' + escapeAttr(finalUrl) + '" target="_blank" rel="noopener" ' +
        'class="source-button" data-source-url="' + escapeAttr(finalUrl) + '">' +
        'Open source<span class="source-button-arrow">&nbsp;&#8599;</span></a>';
}

export function agendaButton(agendaUrl) {
    if (!isHttpUrl(agendaUrl)) return "";
    return '<a href="' + escapeAttr(agendaUrl) + '" target="_blank" rel="noopener" ' +
        'class="source-button secondary" data-source-url="' + escapeAttr(agendaUrl) + '">' +
        'Open agenda<span class="source-button-arrow">&nbsp;&#8599;</span></a>';
}

export function documentHref(documentId, pageNumber) {
    var href = BASE_PATH + "doc/" + encodeURIComponent(documentId);
    var qs = [];
    if (pageNumber) qs.push("page=" + String(pageNumber));
    if (state.currentQuery.length > 0) qs.push("q=" + encodeURIComponent(state.currentQuery));
    return qs.length > 0 ? href + "?" + qs.join("&") : href;
}

export function readDocumentLink(documentId, pageNumber) {
    return '<a href="' + escapeAttr(documentHref(documentId, pageNumber)) + '" ' +
        'class="source-button secondary doc-link" data-doc-id="' + escapeAttr(documentId) +
        '" data-page="' + String(pageNumber) + '">Read document</a>';
}
