import { API_BASE, LIMIT, state } from "./state.js";
import { catalogDiv, documentDiv, resultsDiv } from "./dom.js";
import { escapeHtml } from "./format.js";
import { loadCatalog } from "./catalog.js";
import { requestFilters, showSortOrder } from "./filters.js";
import { filterQueryString, hasAnyFilter, syncUrlForSearch } from "./links.js";
import { showCatalog } from "./agencies.js";
import { decorateScope, renderResults } from "./results.js";
import { closeViewer } from "./viewer.js";

export function doSearch(query, offset, opts) {
    var trimmed = query.trim();
    var filters = requestFilters();
    if (trimmed.length === 0 && !hasAnyFilter(filters)) {
        showCatalog();
        return;
    }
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

    loadCatalog().catch(function () { /* chips fall back to slugs */ });

    fetch(url)
        .then(function (res) {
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
            var elapsed = Math.round(performance.now() - t0);
            renderResults(data, elapsed);
            loadCatalog().then(function () { decorateScope(data); }, function () { /* slugs stay */ });
        })
        .catch(function (err) {
            resultsDiv.innerHTML = '<div class="error">' + escapeHtml(err.message) + "</div>";
        });
}
