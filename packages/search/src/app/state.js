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
    activeViewerController: null,
    catalogData: null,
    catalogPromise: null,
    viewToken: 0,
    viewController: null,
};

export function emptyFilters() {
    return { jurisdictions: [], body: "", date: "", sort: "" };
}

export function beginView() {
    state.viewToken += 1;
    if (state.viewController !== null) {
        state.viewController.abort();
    }
    state.viewController = new AbortController();
    return {
        token: state.viewToken,
        signal: state.viewController.signal,
    };
}

export function isCurrentView(token) {
    return token === state.viewToken;
}
