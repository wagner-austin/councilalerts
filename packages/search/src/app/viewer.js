import { API_BASE, state } from "./state.js";
import { escapeHtml, formatPageContent, isHttpUrl } from "./format.js";
import { readDocumentLink } from "./links.js";
import { navigateToDocument } from "./document.js";

export function closeViewer() {
    var controller = state.activeViewerController;
    state.activeViewerController = null;
    if (state.activeViewerEl) {
        state.activeViewerEl.remove();
        state.activeViewerEl = null;
    }
    if (state.activeResultEl) {
        state.activeResultEl.classList.remove("is-open");
        state.activeResultEl.querySelector(".expand-toggle").setAttribute("aria-expanded", "false");
        state.activeResultEl.style.borderColor = "";
        state.activeResultEl = null;
    }
    if (controller !== null) {
        controller.abort();
    }
}

export function openDocument(docId, matchedPage, resultEl) {
    if (state.activeResultEl === resultEl) {
        closeViewer();
        return;
    }
    closeViewer();
    state.activeResultEl = resultEl;
    resultEl.classList.add("is-open");
    resultEl.querySelector(".expand-toggle").setAttribute("aria-expanded", "true");

    var detail = resultEl.querySelector(".result-detail");
    if (detail) { detail.remove(); }

    var detailDiv = document.createElement("div");
    detailDiv.className = "result-detail";
    detailDiv.innerHTML = '<div class="status">Loading...</div>';
    resultEl.appendChild(detailDiv);
    state.activeViewerEl = detailDiv;
    var controller = new AbortController();
    state.activeViewerController = controller;

    var pageOffset = Math.max(0, matchedPage - 2);
    var url = API_BASE + "/documents/" + encodeURIComponent(docId) +
        "/pages?offset=" + String(pageOffset) + "&limit=5";

    fetch(url, { signal: controller.signal })
        .then(function (res) {
            if (state.activeViewerEl !== detailDiv) return null;
            if (!res.ok) throw new Error("Failed to load (" + String(res.status) + ")");
            return res.json();
        })
        .then(function (data) {
            if (state.activeViewerEl !== detailDiv || data === null) return;
            var html = "";
            if (typeof data.redirectedFrom === "string") {
                html += '<div class="status">This document was merged with a ' +
                    'duplicate. Showing the current copy.</div>';
            }
            if (data.document && typeof data.document.transcriptNotice === "string" &&
                data.document.transcriptNotice.length > 0) {
                html += '<p class="transcript-notice">' + escapeHtml(data.document.transcriptNotice) + "</p>";
            }
            var videoUrl = data.document && isHttpUrl(data.document.source) ? data.document.source : "";
            for (var i = 0; i < data.pages.length; i++) {
                var p = data.pages[i];
                var isMatch = p.pageNumber === matchedPage;
                html += '<div class="page' + (isMatch ? " page-matched" : "") + '">' +
                    '<div class="page-label">Page ' + String(p.pageNumber) +
                    (isMatch ? " &mdash; matched" : "") + "</div>" +
                    '<div class="page-content">' +
                    formatPageContent(p.content, state.currentQuery, videoUrl) +
                    "</div></div>";
            }
            html += '<div class="doc-actions">' + readDocumentLink(docId, matchedPage) + "</div>";
            detailDiv.innerHTML = html;
            var link = detailDiv.querySelector(".doc-link");
            if (link) {
                link.addEventListener("click", function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    navigateToDocument(docId, matchedPage);
                });
            }
        })
        .catch(function (err) {
            if (state.activeViewerEl !== detailDiv) return;
            detailDiv.innerHTML = '<div class="error">' + escapeHtml(err.message) + "</div>";
        });
}
