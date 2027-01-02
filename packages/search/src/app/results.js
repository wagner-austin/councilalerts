import { LIMIT, state } from "./state.js";
import { resultsDiv } from "./dom.js";
import { escapeAttr, escapeHtml, formatCount, formatDate, highlightSnippet } from "./format.js";
import { agencyNoun, findBody } from "./catalog.js";
import { agencyLabel, requestedJurisdictions, showSortOrder } from "./filters.js";
import { agendaButton, dividerSpan, readDocumentLink, sourceButton } from "./links.js";
import { meetingHeader, moreMatchesLine, otherMeetingsLine, placementLine } from "./meeting-card.js";
import { scopedAgencySummary, wireBodyChips } from "./agencies.js";
import { openDocument } from "./viewer.js";
import { navigateToDocument } from "./document.js";
import { doSearch } from "./search.js";

function filedUnderLine(entries) {
    if (!entries || entries.length === 0) return "";
    var labels = [];
    for (var i = 0; i < entries.length; i++) {
        labels.push(escapeHtml(entries[i].jurisdictionLabel + " " + entries[i].bodyLabel +
            " (" + entries[i].docTypeLabel + ")"));
    }
    return '<div class="result-filed-under">Also filed under ' + labels.join(", ") + "</div>";
}

function relaxedNotice(data) {
    var coverage = data.coverageNotice === null ? "" :
        '<div class="coverage-notice relaxed-notice">' + escapeHtml(data.coverageNotice) + '</div>';
    var terms = data.relaxedFacets;
    if (!terms || terms.length === 0) return coverage;
    var quoted = [];
    for (var i = 0; i < terms.length; i++) {
        quoted.push("&ldquo;" + escapeHtml(terms[i]) + "&rdquo;");
    }
    var subject = terms.length === 1 ? "it was" : "they were";
    return coverage + '<div class="relaxed-notice">No documents matched when ' +
        quoted.join(", ") + (terms.length === 1 ? " was" : " were") +
        " used as a filter, so " + subject +
        " searched as ordinary words instead.</div>";
}

function chip(text) {
    return '<span class="filter-chip">' + escapeHtml(text) + "</span>";
}

function activeFilterChips() {
    var filters = state.currentFilters;
    var chips = "";
    var ticked = filters.jurisdictions;
    var requested = requestedJurisdictions();
    if (requested.length === 1) {
        chips += chip(agencyLabel(requested[0]));
    } else if (ticked.length > 3) {
        chips += chip(String(ticked.length) + " " + agencyNoun().toLowerCase());
    } else {
        for (var i = 0; i < ticked.length; i++) chips += chip(agencyLabel(ticked[i]));
    }
    if (filters.body) {
        var b = null;
        for (var r = 0; b === null && r < requested.length; r++) b = findBody(requested[r], filters.body);
        chips += chip(b !== null ? b.bodyLabel : filters.body);
    }
    if (filters.date) chips += chip(formatDate(filters.date));
    return chips;
}

export function decorateScope(data) {
    var summary = document.getElementById("scope-summary");
    var chips = document.getElementById("filter-chips");
    var where = document.getElementById("matched-where");
    if (summary !== null) {
        summary.innerHTML = scopedAgencySummary(data.offset);
        wireBodyChips(summary);
    }
    if (chips !== null) chips.innerHTML = activeFilterChips();
    if (where !== null) where.innerHTML = matchedWhere(data);
}

function scopeSlot(offset) {
    return '<div id="scope-summary">' + scopedAgencySummary(offset) + "</div>";
}

function resultCardHtml(r, meeting, i) {
    var titleTag = meeting === null ? "div" : "h3";
    var ownAgenda = meeting !== null && r.meetingAgendaUrl === meeting.agendaUrl ? null : r.meetingAgendaUrl;
    var dateSegment = r.meetingDate
        ? dividerSpan() + escapeHtml(formatDate(r.meetingDate))
        : dividerSpan() + '<span class="body-empty">no meeting date</span>';
    var itemSegment = r.agendaItem !== null
        ? dividerSpan() + "Item " + escapeHtml(r.agendaItem)
        : "";
    return '<div class="result" id="result-' + String(i) + '" data-doc-id="' +
        escapeAttr(r.documentId) + '" data-page="' + String(r.pageNumber) +
        '" data-idx="' + String(i) + '">' +
        '<div class="result-top">' +
        '<div class="result-title-block">' +
        "<" + titleTag + ' class="result-title" title="' + escapeAttr(r.title) + '">' + escapeHtml(r.heading) + "</" + titleTag + ">" +
        '<div class="result-meta">' +
        '<span class="jurisdiction-label">' + escapeHtml(r.jurisdictionLabel) + '</span>' +
        dividerSpan() +
        '<span class="body-label">' + escapeHtml(r.bodyLabel) + '</span>' +
        dividerSpan() +
        '<span class="category-chip">' + escapeHtml(r.docTypeLabel) + '</span>' +
        dateSegment +
        itemSegment +
        dividerSpan() + 'Page ' + String(r.pageNumber) +
        "</div>" +
        placementLine(r) +
        otherMeetingsLine(r, meeting) +
        filedUnderLine(r.alsoFiledUnder) +
        "</div>" +
        '<div class="result-actions">' +
        sourceButton(r.source, r.deepLinkSeconds) +
        agendaButton(ownAgenda) +
        readDocumentLink(r.documentId, r.pageNumber) +
        "</div>" +
        "</div>" +
        '<div class="result-snippet">' + highlightSnippet(r.snippet) + "</div>" +
        '<button type="button" class="expand-toggle" aria-expanded="false">' +
        '<span class="expand-label-collapsed">See more</span>' +
        '<span class="expand-label-expanded">See less</span>' +
        '<span class="expand-chevron" aria-hidden="true">&#9662;</span>' +
        "</button>" +
        "</div>";
}

function onCardClick(e) {
    var sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    if (e.target.closest(".page, .page-content")) {
        return;
    }
    var docId = this.getAttribute("data-doc-id");
    var pageNumber = Number(this.getAttribute("data-page"));
    var docLink = e.target.closest(".doc-link");
    if (docLink) {
        e.preventDefault();
        navigateToDocument(docId, pageNumber);
        return;
    }
    var srcBtn = e.target.closest(".source-button");
    if (srcBtn) {
        return;
    }
    openDocument(docId, pageNumber, this);
}

function matchedWhere(data) {
    var noun = agencyNoun().toLowerCase();
    if (data.matchingJurisdictions === 1) {
        noun = noun === "cities" ? "city" : "agency";
    }
    return escapeHtml(formatCount(data.matchingJurisdictions) + " " + noun);
}

function noResultsText(data) {
    if (!data.wordsTooCommon) return "No results found.";
    return "Every word of &ldquo;" + escapeHtml(state.currentQuery) +
        "&rdquo; is too common to search on. Try more specific words.";
}

export function renderResults(data, elapsed) {
    showSortOrder(data.sort === "relevance" ? "relevance" : "");
    if (data.totalGroups === 0) {
        resultsDiv.innerHTML = scopeSlot(data.offset) + relaxedNotice(data) +
            '<div class="results-meta"><span id="filter-chips">' + activeFilterChips() + "</span></div>" +
            '<div class="status">' + noResultsText(data) + "</div>";
        wireBodyChips(resultsDiv);
        return;
    }

    var capped = data.matchingDocumentsCapped === true;
    var recentNote = data.sort === "relevance" && (capped || data.matchingDocuments > data.totalMatches)
        ? " &middot; ranked from newest matches"
        : "";
    var html = scopeSlot(data.offset) + relaxedNotice(data) +
        '<div class="results-meta">' +
        "<span>" + escapeHtml(formatCount(data.matchingDocuments) + (capped ? "+" : "")) +
        (data.matchingDocuments === 1 && !capped ? " document" : " documents") +
        ' in <span id="matched-where">' + matchedWhere(data) + "</span>" +
        recentNote +
        " &middot; " + elapsed + "ms" +
        '</span><span id="filter-chips">' + activeFilterChips() + "</span>" +
        "</div>";

    var i = 0;
    for (var g = 0; g < data.groups.length; g++) {
        var group = data.groups[g];
        if (group.meeting !== null) html += '<section class="meeting">' + meetingHeader(group.meeting);
        for (var m = 0; m < group.matches.length; m++, i++) {
            html += resultCardHtml(group.matches[m], group.meeting, i);
        }
        html += moreMatchesLine(group);
        if (group.meeting !== null) html += "</section>";
    }

    if (data.totalGroups > LIMIT) {
        html += '<div class="pagination"><div class="pagination-buttons">';
        html += '<button id="prev-btn"' + (data.offset === 0 ? " disabled" : "") + '>Previous</button>';
        html += '<button id="next-btn"' + (data.offset + LIMIT >= data.totalGroups ? " disabled" : "") + '>Next</button>';
        html += '</div><div class="page-count">Page ' + escapeHtml(formatCount(Math.floor(data.offset / LIMIT) + 1)) +
            " of " + escapeHtml(formatCount(Math.ceil(data.totalGroups / LIMIT))) + "</div></div>";
    }

    resultsDiv.innerHTML = html;
    wireBodyChips(resultsDiv);

    var prevBtn = document.getElementById("prev-btn");
    var nextBtn = document.getElementById("next-btn");
    if (prevBtn) prevBtn.addEventListener("click", function () { doSearch(state.currentQuery, state.currentOffset - LIMIT); });
    if (nextBtn) nextBtn.addEventListener("click", function () { doSearch(state.currentQuery, state.currentOffset + LIMIT); });

    var cards = resultsDiv.querySelectorAll(".result");
    for (var j = 0; j < cards.length; j++) {
        cards[j].addEventListener("click", onCardClick);
    }
}
