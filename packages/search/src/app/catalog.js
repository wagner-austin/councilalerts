import { API_BASE, state } from "./state.js";
import { populateFilterOptions } from "./filters.js";

export function loadCatalog() {
    if (state.catalogPromise !== null) return state.catalogPromise;
    state.catalogPromise = fetch(API_BASE + "/catalog")
        .then(function (res) {
            if (!res.ok) throw new Error("Catalog failed (" + String(res.status) + ")");
            return res.json();
        })
        .then(function (data) {
            state.catalogData = data;
            populateFilterOptions();
            return data;
        })
        .catch(function (err) {
            state.catalogPromise = null;
            throw err;
        });
    return state.catalogPromise;
}

export function findJurisdiction(slug) {
    if (state.catalogData === null) return null;
    for (var i = 0; i < state.catalogData.jurisdictions.length; i++) {
        if (state.catalogData.jurisdictions[i].jurisdiction === slug) return state.catalogData.jurisdictions[i];
    }
    return null;
}

export function findBody(jurisdictionSlug, bodySlug) {
    var j = findJurisdiction(jurisdictionSlug);
    if (j === null) return null;
    for (var i = 0; i < j.bodies.length; i++) {
        if (j.bodies[i].body === bodySlug) return j.bodies[i];
    }
    return null;
}

export function labelsForCategory(category) {
    var parts = category.split(".");
    var fallback = { jurisdictionLabel: parts[0] || "", bodyLabel: parts[1] || "", docTypeLabel: parts[2] || "" };
    if (state.catalogData === null) return fallback;
    var j = findJurisdiction(parts[0]);
    if (j === null) return fallback;
    var b = findBody(parts[0], parts[1]);
    if (b === null) return { jurisdictionLabel: j.jurisdictionLabel, bodyLabel: parts[1] || "", docTypeLabel: parts[2] || "" };
    for (var i = 0; i < b.categories.length; i++) {
        if (b.categories[i].category === category) {
            return { jurisdictionLabel: j.jurisdictionLabel, bodyLabel: b.bodyLabel, docTypeLabel: b.categories[i].docTypeLabel };
        }
    }
    return { jurisdictionLabel: j.jurisdictionLabel, bodyLabel: b.bodyLabel, docTypeLabel: parts[2] || "" };
}

export function kindLabelFor(kind) {
    for (var i = 0; state.catalogData !== null && i < state.catalogData.kinds.length; i++) {
        if (state.catalogData.kinds[i].kind === kind) return state.catalogData.kinds[i].kindLabel;
    }
    return kind;
}

export function agencyNoun() {
    var kinds = state.catalogData !== null ? state.catalogData.kinds : [];
    return kinds.length === 1 ? kinds[0].kindLabel : "Agencies";
}

export function hasBodyChoice(j) {
    return liveBodies(j).length > 1;
}

export function agenciesOfKind(kind) {
    if (state.catalogData === null) return [];
    return state.catalogData.jurisdictions.filter(function (j) { return kind === "" || j.kind === kind; });
}

export function liveBodies(j) {
    return j.bodies.filter(function (b) { return b.documents > 0; });
}
