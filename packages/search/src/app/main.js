import { BASE_PATH, LIMIT, emptyFilters, state } from "./state.js";
import {
    agencyPanel, agencyPicker, bodySelect, clearFiltersBtn, homeLink,
    queryInput, searchBtn, sortSelect, documentDiv,
} from "./dom.js";
import { populateFilterOptions, toggleAgency } from "./filters.js";
import { hasAnyFilter } from "./links.js";
import { showCatalog } from "./agencies.js";
import { doSearch } from "./search.js";
import { loadWholeDocument, parseDocumentRoute } from "./document.js";

function refilter() {
    populateFilterOptions();
    doSearch(queryInput.value, 0);
}

searchBtn.addEventListener("click", function () {
    doSearch(queryInput.value, 0);
});
queryInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") doSearch(queryInput.value, 0);
});

agencyPanel.addEventListener("change", function (e) {
    var box = e.target;
    if (!box || box.type !== "checkbox") return;
    toggleAgency(box.value, box.checked);
    if (state.agencyNone) {
        populateFilterOptions();
        return;
    }
    refilter();
});

function closePicker() {
    agencyPicker.open = false;
    if (state.agencyNone) {
        state.agencyNone = false;
        populateFilterOptions();
    }
}
document.addEventListener("click", function (e) {
    if (agencyPicker.open && !agencyPicker.contains(e.target)) closePicker();
});
agencyPicker.addEventListener("toggle", function () {
    if (!agencyPicker.open && state.agencyNone) closePicker();
});
bodySelect.addEventListener("change", function () {
    state.currentFilters.body = bodySelect.value;
    refilter();
});

sortSelect.addEventListener("change", function () {
    state.currentFilters.sort = sortSelect.value;
    refilter();
});
clearFiltersBtn.addEventListener("click", function () {
    state.agencyNone = false;
    state.currentFilters = emptyFilters();
    refilter();
});
homeLink.addEventListener("click", function (e) {
    e.preventDefault();
    state.currentQuery = "";
    state.currentOffset = 0;
    state.agencyNone = false;
    state.currentFilters = emptyFilters();
    queryInput.value = "";
    populateFilterOptions();
    if (typeof window.history !== "undefined" &&
        typeof window.history.pushState === "function" &&
        window.location.pathname + window.location.search !== BASE_PATH) {
        window.history.pushState({}, "", BASE_PATH);
    }
    showCatalog();
    queryInput.focus();
});

function readSearchParamsFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var q = params.get("q") || "";
    var pageStr = params.get("p");
    var page = pageStr !== null ? Number(pageStr) : 1;
    if (!isFinite(page) || page < 1) page = 1;
    return {
        q: q,
        offset: (page - 1) * LIMIT,
        filters: {
            jurisdictions: (params.get("jurisdiction") || "").split(",")
                .map(function (s) { return s.trim(); })
                .filter(function (s, i, all) { return s.length > 0 && all.indexOf(s) === i; }),
            body: params.get("body") || "",
            date: params.get("date") || "",
            sort: params.get("sort") || "",
        },
        page: Number(params.get("page") || "0"),
    };
}

export function dispatchRoute(opts) {
    var docId = parseDocumentRoute(window.location.pathname);
    var p = readSearchParamsFromUrl();
    state.currentQuery = p.q;
    if (docId === "") {
        documentDiv.innerHTML = '<div class="error">Invalid document address</div>';
        return;
    }
    if (docId !== null) {
        queryInput.value = p.q;
        loadWholeDocument(docId, p.page > 0 ? p.page : 0);
        return;
    }
    state.currentFilters = p.filters;
    state.agencyNone = false;
    queryInput.value = p.q;
    populateFilterOptions();
    if (p.q.length === 0 && !hasAnyFilter(p.filters)) {
        state.currentOffset = 0;
        showCatalog();
        return;
    }
    doSearch(p.q, p.offset, opts);
}

window.addEventListener("popstate", function () {
    dispatchRoute({ replace: true });
});

if (parseDocumentRoute(window.location.pathname) === null) {
    queryInput.focus();
}
dispatchRoute({ replace: true });
