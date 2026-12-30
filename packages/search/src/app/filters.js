import { state } from "./state.js";
import { escapeAttr, escapeHtml } from "./format.js";
import { agencyFieldLabel, agencyPanel, agencyPickerLabel, bodyField, bodySelect, sortSelect } from "./dom.js";
import { agenciesOfKind, agencyNoun, findJurisdiction, hasBodyChoice, kindLabelFor } from "./catalog.js";

export function requestedJurisdictions() {
    return state.currentFilters.jurisdictions.slice();
}

export function requestFilters() {
    return {
        jurisdictions: requestedJurisdictions(),
        body: state.currentFilters.body,
        date: state.currentFilters.date,
        sort: state.currentFilters.sort,
    };
}

function allAgencies() {
    return agenciesOfKind("");
}

export function normalizeTicked() {
    var ticked = state.currentFilters.jurisdictions;
    var all = allAgencies();
    if (all.length > 1 && ticked.length === all.length &&
        all.every(function (j) { return ticked.indexOf(j.jurisdiction) !== -1; })) {
        state.currentFilters.jurisdictions = [];
    }
    if (state.currentFilters.jurisdictions.length !== 1) state.currentFilters.body = "";
}

export function agencyLabel(slug) {
    var j = findJurisdiction(slug);
    return j !== null ? j.jurisdictionLabel : slug;
}

function kindAllTicked(kind, ticked) {
    if (state.agencyNone) return false;
    if (ticked.length === 0) return true;
    return agenciesOfKind(kind).every(function (j) { return ticked.indexOf(j.jurisdiction) !== -1; });
}

function pickerLabel() {
    var ticked = state.currentFilters.jurisdictions;
    var noun = agencyNoun().toLowerCase();
    if (state.agencyNone) return "Choose " + noun;
    if (ticked.length === 0) return "All " + noun;
    if (ticked.length === 1) return agencyLabel(ticked[0]);
    var kinds = state.catalogData.kinds;
    for (var k = 0; k < kinds.length; k++) {
        var ofKind = agenciesOfKind(kinds[k].kind);
        if (ofKind.length === ticked.length && kindAllTicked(kinds[k].kind, ticked)) {
            return "All " + kinds[k].kindLabel.toLowerCase();
        }
    }
    if (ticked.length > 2) return String(ticked.length) + " " + noun;
    return ticked.map(agencyLabel).join(", ");
}

function checkboxHtml(value, label, checked, extraClass) {
    return '<label' + (extraClass ? ' class="' + extraClass + '"' : "") + '><span class="picker-name">' +
        escapeHtml(label) + '</span><input type="checkbox" value="' + escapeAttr(value) + '"' +
        (checked ? " checked" : "") + "></label>";
}

function renderAgencyPanel() {
    var agencies = allAgencies();
    var ticked = state.currentFilters.jurisdictions;
    var noun = agencyNoun();
    var grouped = state.catalogData.kinds.length > 1;
    var html = agencies.length > 10
        ? '<input type="search" id="agency-find" placeholder="Find by name" aria-label="Find ' +
            escapeAttr(noun.toLowerCase()) + ' by name">'
        : "";
    agencyFieldLabel.textContent = noun;
    html += checkboxHtml("", "All " + noun.toLowerCase(), !state.agencyNone && ticked.length === 0, "picker-all");
    var heading = "";
    for (var i = 0; i < agencies.length; i++) {
        var j = agencies[i];
        if (grouped && j.kind !== heading) {
            heading = j.kind;
            html += checkboxHtml("kind:" + j.kind, kindLabelFor(j.kind), kindAllTicked(j.kind, ticked), "picker-group");
        }
        var checked = !state.agencyNone && (ticked.length === 0 || ticked.indexOf(j.jurisdiction) !== -1);
        html += checkboxHtml(j.jurisdiction, j.jurisdictionLabel, checked, "");
    }
    agencyPanel.innerHTML = html;
    agencyPickerLabel.textContent = pickerLabel();
    var find = document.getElementById("agency-find");
    if (find) {
        find.addEventListener("input", function () {
            var needle = find.value.trim().toLowerCase();
            var rows = agencyPanel.querySelectorAll("label:not(.picker-all):not(.picker-group)");
            for (var r = 0; r < rows.length; r++) {
                rows[r].style.display = rows[r].textContent.toLowerCase().indexOf(needle) !== -1 ? "" : "none";
            }
        });
    }
}

export function toggleAgency(value, checked) {
    var all = allAgencies().map(function (j) { return j.jurisdiction; });
    var ticked = state.agencyNone ? [] : (state.currentFilters.jurisdictions.length > 0
        ? state.currentFilters.jurisdictions.slice()
        : all.slice());
    if (value === "") {
        state.agencyNone = !checked;
        state.currentFilters.jurisdictions = [];
        state.currentFilters.body = "";
        return;
    }
    var slugs = value.indexOf("kind:") === 0
        ? agenciesOfKind(value.slice(5)).map(function (j) { return j.jurisdiction; })
        : [value];
    if (checked) {
        for (var i = 0; i < slugs.length; i++) if (ticked.indexOf(slugs[i]) === -1) ticked.push(slugs[i]);
    } else {
        ticked = ticked.filter(function (slug) { return slugs.indexOf(slug) === -1; });
    }
    state.agencyNone = ticked.length === 0;
    state.currentFilters.jurisdictions = ticked;
    normalizeTicked();
}

function bodyOptionsHtml(j, selected) {
    var html = '<option value="">All bodies</option>';
    for (var b = 0; b < j.bodies.length; b++) {
        if (j.bodies[b].documents === 0) continue;
        var value = j.bodies[b].body;
        html += '<option value="' + escapeAttr(value) + '"' + (value === selected ? " selected" : "") + ">" +
            escapeHtml(j.bodies[b].bodyLabel) + "</option>";
    }
    return html;
}

export function showSortOrder(answered) {
    state.answeredSort = answered;
    var selected = state.currentFilters.sort === "date" ? "" : state.currentFilters.sort;
    sortSelect.value = selected || answered;
}

export function populateFilterOptions() {
    showSortOrder(state.answeredSort);
    if (state.catalogData === null) return;
    renderAgencyPanel();
    var requested = requestedJurisdictions();
    var found = requested.length === 1 ? findJurisdiction(requested[0]) : null;
    var one = found !== null && hasBodyChoice(found) ? found : null;
    bodyField.hidden = one === null;
    bodySelect.innerHTML = one === null ? "" : bodyOptionsHtml(one, state.currentFilters.body);
}
