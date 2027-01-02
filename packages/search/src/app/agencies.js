import { beginView, isCurrentView, state } from "./state.js";
import { catalogDiv, documentDiv, queryInput, resultsDiv } from "./dom.js";
import { dateRange, escapeAttr, escapeHtml, formatCount } from "./format.js";
import { agencyNoun, findJurisdiction, hasBodyChoice, liveBodies, loadCatalog } from "./catalog.js";
import { normalizeTicked, populateFilterOptions, requestedJurisdictions, showSortOrder } from "./filters.js";
import { searchHref } from "./links.js";
import { closeViewer } from "./viewer.js";
import { doSearch } from "./search.js";

function renderCatalog(data) {
    var noun = agencyNoun().toLowerCase();
    var bodiesColumn = data.jurisdictions.some(hasBodyChoice);
    var html = '<p class="catalog-summary">' +
        escapeHtml(formatCount(data.documents)) + " documents from " +
        escapeHtml(String(data.jurisdictions.length)) + " " + escapeHtml(noun) + ". " +
        "Search them all, or choose " + escapeHtml(noun) + " above.</p>";
    for (var k = 0; k < data.kinds.length; k++) {
        var kind = data.kinds[k];
        var agencies = data.jurisdictions.filter(function (j) { return j.kind === kind.kind; });
        html += '<details class="kind-group" data-kind="' + escapeAttr(kind.kind) + '"><summary>' +
            '<span class="kind-name">' + escapeHtml(kind.kindLabel) + "</span>" +
            '<span class="kind-meta">' + escapeHtml(String(agencies.length)) + " " +
            escapeHtml(agencies.length === 1 ? "agency" : kind.kindLabel.toLowerCase()) + "</span></summary>" +
            '<table class="agency-list"><thead><tr><th>Name</th>' +
            (bodiesColumn ? '<th class="num">Bodies</th>' : "") +
            '<th class="num">Documents</th><th>Meetings</th></tr></thead><tbody>';
        for (var a = 0; a < agencies.length; a++) {
            var j = agencies[a];
            html += "<tr>" +
                '<td><a class="agency-link" href="' +
                escapeAttr(searchHref("", { jurisdictions: [j.jurisdiction], body: "", date: "" }, 0)) +
                '" data-jurisdiction="' + escapeAttr(j.jurisdiction) + '">' + escapeHtml(j.jurisdictionLabel) + "</a></td>" +
                (bodiesColumn ? '<td class="num" data-label="Bodies">' + escapeHtml(String(liveBodies(j).length)) + "</td>" : "") +
                '<td class="num" data-label="Documents">' + escapeHtml(formatCount(j.documents)) + "</td>" +
                '<td data-label="Meetings">' + escapeHtml(dateRange(j.oldestMeetingDate, j.newestMeetingDate)) + "</td>" +
                "</tr>";
        }
        html += "</tbody></table></details>";
    }
    catalogDiv.innerHTML = html;

    var links = catalogDiv.querySelectorAll("a.agency-link");
    for (var l = 0; l < links.length; l++) {
        links[l].addEventListener("click", function (e) {
            e.preventDefault();
            chooseAgency(this.getAttribute("data-jurisdiction") || "", "");
        });
    }
}

export function showCatalog() {
    var view = beginView();
    closeViewer();
    resultsDiv.innerHTML = "";
    showSortOrder("");
    documentDiv.innerHTML = "";
    catalogDiv.innerHTML = '<div class="status">Loading the collection...</div>';
    loadCatalog()
        .then(function (data) {
            if (!isCurrentView(view.token)) return;
            renderCatalog(data);
        })
        .catch(function (err) {
            if (!isCurrentView(view.token)) return;
            catalogDiv.innerHTML = '<div class="error">' + escapeHtml(err.message) + "</div>";
        });
}

function agencySummaryHtml(j) {
    var bodies = hasBodyChoice(j) ? liveBodies(j) : [];
    var chips = "";
    for (var b = 0; b < bodies.length; b++) {
        chips += '<a class="body-chip" href="' +
            escapeAttr(searchHref("", { jurisdictions: [j.jurisdiction], body: bodies[b].body, date: "" }, 0)) +
            '" data-jurisdiction="' + escapeAttr(j.jurisdiction) + '" data-body="' + escapeAttr(bodies[b].body) + '">' +
            escapeHtml(bodies[b].bodyLabel) + " " + escapeHtml(formatCount(bodies[b].documents)) + "</a>";
    }
    var range = dateRange(j.oldestMeetingDate, j.newestMeetingDate);
    return '<section class="agency-summary" data-jurisdiction="' + escapeAttr(j.jurisdiction) + '">' +
        '<div class="agency-name">' + escapeHtml(j.jurisdictionLabel) + "</div>" +
        '<div class="agency-facts">' +
        "<span><strong>" + escapeHtml(formatCount(j.documents)) + "</strong> documents</span>" +
        (bodies.length > 0 ? "<span><strong>" + escapeHtml(String(bodies.length)) + "</strong> bodies</span>" : "") +
        (range ? "<span>Meetings <strong>" + escapeHtml(range) + "</strong></span>" : "") +
        "</div>" +
        (chips ? "<div>" + chips + "</div>" : "") +
        "</section>";
}

export function scopedAgencySummary(offset) {
    var requested = requestedJurisdictions();
    var j = requested.length === 1 && offset === 0 ? findJurisdiction(requested[0]) : null;
    return j !== null ? agencySummaryHtml(j) : "";
}

export function wireBodyChips(container) {
    var links = container.querySelectorAll("a.body-chip");
    for (var l = 0; l < links.length; l++) {
        links[l].addEventListener("click", function (e) {
            e.preventDefault();
            chooseAgency(this.getAttribute("data-jurisdiction") || "", this.getAttribute("data-body") || "");
        });
    }
}

export function chooseAgency(slug, body) {
    state.agencyNone = false;
    state.currentFilters = { jurisdictions: [slug], body: body, date: "", sort: "" };
    normalizeTicked();
    populateFilterOptions();
    queryInput.value = "";
    doSearch("", 0);
}
