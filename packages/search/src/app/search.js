import { API_BASE, LIMIT, beginView, isCurrentView, state } from "./state.js";
import { catalogDiv, documentDiv, resultsDiv } from "./dom.js";
import { escapeHtml } from "./format.js";
import { loadCatalog } from "./catalog.js";
import { requestFilters, showSortOrder } from "./filters.js";
import { filterQueryString, hasAnyFilter, syncUrlForSearch, syncUrlToBase } from "./links.js";
import { showCatalog } from "./agencies.js";
import { decorateScope, renderResults } from "./results.js";
import { closeViewer } from "./viewer.js";

export function doSearch(query, offset, opts) {
    var trimmed = query.trim();
    var filters = requestFilters();
    if (trimmed.length === 0 && !hasAnyFilter(filters)) {
        state.currentQuery = "";
        state.currentOffset = 0;
        syncUrlToBase(opts);
        showCatalog();
        return;
    }
    var view = beginView();
    state.currentQuery = trimmed;
    state.currentOffset = Math.max(0, offset);
    closeViewer();
    catalogDiv.innerHTML = "";
    documentDiv.innerHTML = "";
    resultsDiv.innerHTML = '<div class="status">Searching...</div>';

    showSortOrder("");
    syncUrlForSearch(trimmed, state.currentOffset, opts);

    var url = API_BASE + "/search?q=" + encodeURIComponent(trimmed) +
        "&offset=" + String(state.currentOffset) + "&limit=" + String(LIMIT) +
        filterQueryString(filters);
    var t0 = performance.now();

    loadCatalog().catch(function () {});

    fetch(url, { signal: view.signal })
        .then(function (res) {
            if (!isCurrentView(view.token)) return null;
            if (!res.ok) {
                var fallback = "Search failed (" + String(res.status) + ")";
                return res.json().then(function (body) {
                    throw new Error(body && typeof body.message === "string" ? body.message : fallback);
                }, function () {
                    throw new Error(fallback);
                });
            }
            return res.json();
        })
        .then(function (data) {
            if (!isCurrentView(view.token) || data === null) return;
            var elapsed = Math.round(performance.now() - t0);
            renderResults(data, elapsed);
            loadCatalog().then(function () {
                if (!isCurrentView(view.token)) return;
                decorateScope(data);
            }, function () {});
        })
        .catch(function (err) {
            if (!isCurrentView(view.token)) return;
            resultsDiv.innerHTML = '<div class="error">' + escapeHtml(err.message) + "</div>";
        });
}
