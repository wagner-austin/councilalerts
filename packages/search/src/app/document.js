import { API_BASE, BASE_PATH, DOC_PAGE_BATCH, beginView, isCurrentView, state } from "./state.js";
import { catalogDiv, documentDiv, resultsDiv } from "./dom.js";
import { escapeAttr, escapeHtml, formatCount, formatDate, formatPageContent, isHttpUrl } from "./format.js";
import { labelsForCategory, loadCatalog } from "./catalog.js";
import { requestFilters } from "./filters.js";
import { dividerSpan, documentHref, hasAnyFilter, searchHref, sourceButton } from "./links.js";
import { closeViewer } from "./viewer.js";
import { dispatchRoute } from "./main.js";

export function parseDocumentRoute(pathname) {
    var m = /^\/doc\/([^/]+)\/?$/.exec(pathname);
    if (m === null) return null;

    try {
        return decodeURIComponent(m[1]);
    } catch (error) {
        if (!(error instanceof URIError)) throw error;
        return "";
    }
}

export function navigateToDocument(documentId, pageNumber) {
    if (typeof window.history !== "undefined" && typeof window.history.pushState === "function") {
        window.history.pushState({ doc: documentId, page: pageNumber }, "", documentHref(documentId, pageNumber));
    }
    loadWholeDocument(documentId, pageNumber);
}

function documentMetaHtml(doc) {
    var labels = labelsForCategory(doc.category);
    var date = doc.meetingDate
        ? dividerSpan() + escapeHtml(formatDate(doc.meetingDate))
        : dividerSpan() + '<span class="body-empty">no meeting date</span>';
    return '<div class="result-meta">' +
        '<span class="jurisdiction-label">' + escapeHtml(labels.jurisdictionLabel) + "</span>" +
        dividerSpan() + '<span class="body-label">' + escapeHtml(labels.bodyLabel) + "</span>" +
        dividerSpan() + '<span class="category-chip">' + escapeHtml(labels.docTypeLabel) + "</span>" +
        date +
        dividerSpan() + escapeHtml(formatCount(doc.pageCount)) + " page" + (doc.pageCount === 1 ? "" : "s") +
        "</div>";
}

function pageBlockHtml(p, matchedPage, query, videoUrl) {
    var isMatch = p.pageNumber === matchedPage;
    return '<div class="page' + (isMatch ? " page-matched" : "") + '" id="page-' + String(p.pageNumber) + '">' +
        '<div class="page-label">Page ' + String(p.pageNumber) +
        (isMatch ? " &mdash; matched" : "") + "</div>" +
        '<div class="page-content">' + formatPageContent(p.content, query, videoUrl) + "</div></div>";
}

export function loadWholeDocument(documentId, matchedPage) {
    var view = beginView();
    closeViewer();
    catalogDiv.innerHTML = "";
    resultsDiv.innerHTML = "";
    documentDiv.innerHTML = '<div class="doc-view"><div class="status">Loading document...</div></div>';
    loadCatalog().catch(function () {});

    var query = state.currentQuery;
    var pagesEl = null;
    var progressEl = null;
    var earlierEl = null;
    var laterEl = null;
    var videoUrl = "";

    var first = 0;
    var next = 0;
    var total = 0;
    var fromPage = 0;
    var toPage = 0;
    var busy = false;

    function fetchBatch(offset) {
        var url = API_BASE + "/documents/" + encodeURIComponent(documentId) +
            "/pages?offset=" + String(offset) + "&limit=" + String(DOC_PAGE_BATCH);
        return fetch(url, { signal: view.signal }).then(function (res) {
            if (!isCurrentView(view.token)) return null;
            if (!res.ok) throw new Error("Failed to load (" + String(res.status) + ")");
            return res.json();
        });
    }

    function renderHeader(data) {
        var doc = data.document;
        var backHref = state.currentQuery.length > 0 || hasAnyFilter(requestFilters())
            ? searchHref(state.currentQuery, requestFilters(), state.currentOffset)
            : BASE_PATH;
        var html = '<div class="doc-view">' +
            '<a class="doc-back" href="' + escapeAttr(backHref) + '" id="doc-back">&larr; Back to results</a>';
        if (typeof data.redirectedFrom === "string") {
            html += '<div class="status">This document was merged with a duplicate. Showing the current copy.</div>';
        }
        var transcriptNotice = typeof doc.transcriptNotice === "string" && doc.transcriptNotice.length > 0
            ? '<p class="transcript-notice">' + escapeHtml(doc.transcriptNotice) + "</p>"
            : "";
        html += '<div class="doc-title">' + escapeHtml(doc.title) + "</div>" +
            documentMetaHtml(doc) +
            '<div class="doc-actions">' +
            sourceButton(doc.source, null) +
            "</div>" +
            transcriptNotice +
            '<div class="doc-progress" id="doc-progress"></div>' +
            '<button type="button" class="doc-more" id="doc-earlier" hidden>Show earlier pages</button>' +
            '<div id="doc-pages"></div>' +
            '<button type="button" class="doc-more" id="doc-later" hidden>Show more pages</button>' +
            "</div>";
        documentDiv.innerHTML = html;
        pagesEl = document.getElementById("doc-pages");
        progressEl = document.getElementById("doc-progress");
        earlierEl = document.getElementById("doc-earlier");
        laterEl = document.getElementById("doc-later");
        earlierEl.addEventListener("click", loadEarlier);
        laterEl.addEventListener("click", loadLater);
        var back = document.getElementById("doc-back");
        back.addEventListener("click", function (e) {
            e.preventDefault();
            if (window.history.length > 1 && window.history.state && window.history.state.doc) {
                window.history.back();
            } else {
                window.history.pushState({}, "", backHref);
                dispatchRoute({ replace: true });
            }
        });
    }

    function pagesHtml(data) {
        var html = "";
        for (var i = 0; i < data.pages.length; i++) {
            html += pageBlockHtml(data.pages[i], matchedPage, query, videoUrl);
        }
        return html;
    }

    function showRun() {
        progressEl.textContent = first === 0 && next >= total
            ? formatCount(total) + " page" + (total === 1 ? "" : "s")
            : "Pages " + formatCount(fromPage) + "–" + formatCount(toPage) + " of " + formatCount(total);
        earlierEl.hidden = first === 0;
        laterEl.hidden = next >= total;
    }

    function failed(err) {
        if (!isCurrentView(view.token)) return;
        progressEl.textContent = "Could not load more pages: " + (err.message || String(err));
    }

    function loadEarlier() {
        if (busy || first === 0) return;
        busy = true;
        var offset = Math.max(0, first - DOC_PAGE_BATCH);
        fetchBatch(offset).then(function (data) {
            busy = false;
            if (!isCurrentView(view.token) || data === null) return;

            var anchor = pagesEl.firstElementChild;
            var before = anchor.getBoundingClientRect().top;
            pagesEl.insertAdjacentHTML("afterbegin", pagesHtml(data));
            window.scrollBy(0, anchor.getBoundingClientRect().top - before);
            first = offset;
            if (data.pages.length > 0) fromPage = data.pages[0].pageNumber;
            showRun();
        }, function (err) {
            busy = false;
            failed(err);
        });
    }

    function loadLater() {
        if (busy || next >= total) return;
        busy = true;
        fetchBatch(next).then(function (data) {
            busy = false;
            if (!isCurrentView(view.token) || data === null) return;
            pagesEl.insertAdjacentHTML("beforeend", pagesHtml(data));

            next = data.pages.length > 0 ? next + data.pages.length : total;
            if (data.pages.length > 0) toPage = data.pages[data.pages.length - 1].pageNumber;
            showRun();
        }, function (err) {
            busy = false;
            failed(err);
        });
    }

    function watchLaterEnd() {
        var observer = new IntersectionObserver(function (entries) {
            if (!isCurrentView(view.token)) {
                observer.disconnect();
                return;
            }
            if (entries[0].isIntersecting) loadLater();
        });
        view.signal.addEventListener("abort", function () { observer.disconnect(); }, { once: true });
        observer.observe(laterEl);
    }

    var firstOffset = matchedPage ? Math.floor((matchedPage - 1) / DOC_PAGE_BATCH) * DOC_PAGE_BATCH : 0;
    var run = fetchBatch(firstOffset).then(function (data) {
        if (!isCurrentView(view.token) || data === null) return;
        renderHeader(data);
        videoUrl = isHttpUrl(data.document.source) ? data.document.source : "";
        pagesEl.insertAdjacentHTML("beforeend", pagesHtml(data));
        first = firstOffset;
        total = data.total;
        next = data.pages.length > 0 ? firstOffset + data.pages.length : total;
        if (data.pages.length > 0) {
            fromPage = data.pages[0].pageNumber;
            toPage = data.pages[data.pages.length - 1].pageNumber;
        }
        showRun();
        if (matchedPage) {
            var target = document.getElementById("page-" + String(matchedPage));
            if (target) target.scrollIntoView({ block: "start" });
        }
        watchLaterEnd();
    });

    run.catch(function (err) {
        if (!isCurrentView(view.token)) return;
        documentDiv.innerHTML = '<div class="doc-view">' +
            '<a class="doc-back" href="' + escapeAttr(BASE_PATH) + '">&larr; Back</a>' +
            '<div class="error">' + escapeHtml(err.message) + "</div></div>";
    });
}
