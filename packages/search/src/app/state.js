export const API_BASE = "/api";
export const BASE_PATH = "/";
export const LIMIT = 20;
export const DOC_PAGE_BATCH = 20;

export const state = {
    currentOffset: 0,
    currentQuery: "",

    currentFilters: { jurisdictions: [], body: "", date: "", sort: "" },

    answeredSort: "",

    agencyNone: false,
    activeResultEl: null,
    activeViewerEl: null,
    catalogData: null,
    catalogPromise: null,
    documentLoadToken: 0,
};

export function emptyFilters() {
    return { jurisdictions: [], body: "", date: "", sort: "" };
}
