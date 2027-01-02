import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TRANSCRIPT_NOTICE } from "@councilalerts/public-search-core";

const INDEX_HTML = readFileSync(
  join(import.meta.dirname, "../src/app/index.html"),
  "utf8",
);

interface PendingRequest {
  url: string;
  signal: AbortSignal | undefined;
  resolveJson: (payload: unknown, ok?: boolean, status?: number) => void;
  resolveResponse: (res: { ok: boolean; status: number; json: () => Promise<unknown> }) => void;
  reject: (err: Error) => void;
}

interface CatalogPayload {
  documents: number;
  kinds: Array<{ kind: string; kindLabel: string }>;
  jurisdictions: Array<{
    jurisdiction: string;
    jurisdictionLabel: string;
    kind: string;
    documents: number;
    oldestMeetingDate: string;
    newestMeetingDate: string;
    bodies: Array<{
      body: string;
      bodyLabel: string;
      documents: number;
      categories: Array<{ category: string; docTypeLabel: string }>;
    }>;
  }>;
}

function makeCatalog(): CatalogPayload {
  return {
    documents: 42,
    kinds: [{ kind: "city", kindLabel: "Cities" }],
    jurisdictions: [
      {
        jurisdiction: "oakridge",
        jurisdictionLabel: "Oakridge",
        kind: "city",
        documents: 25,
        oldestMeetingDate: "2024-01-10",
        newestMeetingDate: "2026-03-15",
        bodies: [
          {
            body: "council",
            bodyLabel: "City Council",
            documents: 25,
            categories: [{ category: "oakridge.council.agenda", docTypeLabel: "Agenda" }],
          },
        ],
      },
      {
        jurisdiction: "riverton",
        jurisdictionLabel: "Riverton",
        kind: "city",
        documents: 17,
        oldestMeetingDate: "2024-02-01",
        newestMeetingDate: "2026-04-01",
        bodies: [
          {
            body: "council",
            bodyLabel: "City Council",
            documents: 17,
            categories: [{ category: "riverton.council.minutes", docTypeLabel: "Minutes" }],
          },
        ],
      },
    ],
  };
}

function makeSearchResponse(opts: {
  heading: string;
  snippet: string;
  documentId?: string;
  sort?: string;
  totalGroups?: number;
  totalMatches?: number;
  matchingDocuments?: number;
  matchingDocumentsCapped?: boolean;
  matchingJurisdictions?: number;
  offset?: number;
}) {
  const docId = opts.documentId ?? "doc-1";
  return {
    offset: opts.offset ?? 0,
    totalGroups: opts.totalGroups ?? 1,
    totalMatches: opts.totalMatches ?? opts.matchingDocuments ?? 1,
    matchingDocuments: opts.matchingDocuments ?? 1,
    matchingDocumentsCapped: opts.matchingDocumentsCapped ?? false,
    matchingJurisdictions: opts.matchingJurisdictions ?? 1,
    sort: opts.sort ?? "date",
    coverageNotice: null,
    relaxedFacets: [],
    wordsTooCommon: false,
    groups: [
      {
        meeting: null,
        moreMatches: 0,
        matches: [
          {
            documentId: docId,
            pageNumber: 2,
            title: opts.heading,
            heading: opts.heading,
            jurisdictionLabel: "Oakridge",
            bodyLabel: "City Council",
            docTypeLabel: "Agenda",
            meetingDate: "2026-03-15",
            agendaItem: null,
            meetingAgendaUrl: null,
            source: "https://example.invalid/doc.pdf",
            deepLinkSeconds: null,
            firstPageTimestamp: "",
            snippet: opts.snippet,
            items: [],
            matchingPageCount: 1,
            matchingPages: [2],
            meetings: [],
            alsoFiledUnder: [],
          },
        ],
      },
    ],
  };
}

function makeDocumentResponse(title: string, content: string) {
  return {
    document: {
      title,
      category: "oakridge.council.agenda",
      meetingDate: "2026-03-15",
      pageCount: 1,
      source: "https://example.invalid/doc.pdf",
    },
    total: 1,
    pages: [{ pageNumber: 1, content }],
  };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
  }
}

const savedGlobals = {
  window: globalThis.window,
  document: globalThis.document,
  fetch: globalThis.fetch,
  IntersectionObserver: globalThis.IntersectionObserver,
};

let activeDom: JSDOM | null = null;

async function bootApp(initialPath = "/", opts: { rejectOnAbort?: boolean } = {}) {
  vi.resetModules();
  const dom = new JSDOM(INDEX_HTML, { url: `http://127.0.0.1${initialPath}` });
  activeDom = dom;

  const requests: PendingRequest[] = [];
  const fakeFetch = (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    return new Promise<Response>((resolve, reject) => {
      if (opts.rejectOnAbort && init?.signal !== undefined) {
        const onAbort = () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        };
        if (init.signal.aborted) {
          onAbort();
          return;
        }
        init.signal.addEventListener("abort", onAbort, { once: true });
      }
      const entry: PendingRequest = {
        url,
        signal: init?.signal ?? undefined,
        resolveResponse(res) {
          resolve(res as unknown as Response);
        },
        resolveJson(payload: unknown, ok = true, status = 200) {
          resolve({
            ok,
            status,
            json: () => Promise.resolve(payload),
          } as unknown as Response);
        },
        reject,
      };
      requests.push(entry);
    });
  };

  class FakeIntersectionObserver {
    disconnected = false;
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
  }

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
  Object.defineProperty(globalThis, "fetch", { value: fakeFetch, configurable: true, writable: true });
  Object.defineProperty(globalThis, "IntersectionObserver", {
    value: FakeIntersectionObserver,
    configurable: true,
    writable: true,
  });

  const mainModule = await import("../src/app/main.js");
  return {
    dom,
    window: dom.window,
    document: dom.window.document,
    requests,
    mainModule,
    lastRequest(prefix: string): PendingRequest {
      for (let i = requests.length - 1; i >= 0; i--) {
        const req = requests[i];
        if (req !== undefined && req.url.startsWith(prefix)) return req;
      }
      throw new Error(`No request starting with ${prefix}`);
    },
    allRequests(prefix: string): PendingRequest[] {
      return requests.filter((r) => r.url.startsWith(prefix));
    },
  };
}

afterEach(() => {
  if (activeDom !== null) {
    activeDom.window.close();
    activeDom = null;
  }
  Object.defineProperty(globalThis, "window", { value: savedGlobals.window, configurable: true, writable: true });
  Object.defineProperty(globalThis, "document", { value: savedGlobals.document, configurable: true, writable: true });
  Object.defineProperty(globalThis, "fetch", { value: savedGlobals.fetch, configurable: true, writable: true });
  Object.defineProperty(globalThis, "IntersectionObserver", {
    value: savedGlobals.IntersectionObserver,
    configurable: true,
    writable: true,
  });
});

describe("search app latest-request wins", () => {
  it("ignores a late search response after a newer search answers", async () => {
    const app = await bootApp("/");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "parks";
    searchBtn.click();
    const firstReq = app.lastRequest("/api/search");
    expect(firstReq.url).toContain("q=parks");
    expect(firstReq.signal?.aborted).toBe(false);

    queryInput.value = "transit";
    searchBtn.click();
    const secondReq = app.lastRequest("/api/search");
    expect(secondReq.url).toContain("q=transit");
    expect(firstReq.signal?.aborted).toBe(true);
    expect(secondReq.signal?.aborted).toBe(false);

    secondReq.resolveJson(makeSearchResponse({ heading: "Transit Master Plan", snippet: "Bus rapid <<transit>>." }));
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("Transit Master Plan");

    firstReq.resolveJson(makeSearchResponse({ heading: "Parks Budget", snippet: "Neighborhood <<parks>>." }));
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("Transit Master Plan");
    expect(resultsDiv.textContent).not.toContain("Parks Budget");
  });

  it("ignores a late search error after a newer search answers", async () => {
    const app = await bootApp("/");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "parks";
    searchBtn.click();
    const firstReq = app.lastRequest("/api/search");

    queryInput.value = "transit";
    searchBtn.click();
    const secondReq = app.lastRequest("/api/search");

    secondReq.resolveJson(makeSearchResponse({ heading: "Transit Master Plan", snippet: "Bus <<transit>>." }));
    await flushMicrotasks();

    firstReq.reject(new Error("Search timed out"));
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("Transit Master Plan");
    expect(resultsDiv.textContent).not.toContain("Search timed out");
  });

  it("ignores a late json body from an earlier search response", async () => {
    const app = await bootApp("/");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "parks";
    searchBtn.click();
    const firstReq = app.lastRequest("/api/search");

    let finishFirstJson!: (payload: unknown) => void;
    firstReq.resolveResponse({
      ok: true,
      status: 200,
      json: () => new Promise((resolve) => { finishFirstJson = resolve; }),
    });
    await flushMicrotasks();

    queryInput.value = "transit";
    searchBtn.click();
    const secondReq = app.lastRequest("/api/search");
    secondReq.resolveJson(makeSearchResponse({ heading: "Transit Master Plan", snippet: "Light rail <<transit>>." }));
    await flushMicrotasks();

    finishFirstJson(makeSearchResponse({ heading: "Parks Budget", snippet: "Trail <<parks>>." }));
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("Transit Master Plan");
    expect(resultsDiv.textContent).not.toContain("Parks Budget");
  });

  it("does not overwrite sort order or results when an earlier search answers after a sort change", async () => {
    const app = await bootApp("/");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const sortSelect = app.document.getElementById("filter-sort") as HTMLSelectElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "housing";
    searchBtn.click();
    const dateReq = app.lastRequest("/api/search");

    sortSelect.value = "relevance";
    sortSelect.dispatchEvent(new app.window.Event("change", { bubbles: true }));
    const relevanceReq = app.lastRequest("/api/search");
    expect(relevanceReq.url).toContain("sort=relevance");
    expect(dateReq.signal?.aborted).toBe(true);

    relevanceReq.resolveJson(
      makeSearchResponse({ heading: "Best Housing Match", snippet: "<<Housing>> element.", sort: "relevance" }),
    );
    await flushMicrotasks();
    expect(sortSelect.value).toBe("relevance");

    dateReq.resolveJson(
      makeSearchResponse({ heading: "Newest Housing Match", snippet: "Recent <<housing>>.", sort: "date" }),
    );
    await flushMicrotasks();
    expect(sortSelect.value).toBe("relevance");
    expect(resultsDiv.textContent).toContain("Best Housing Match");
    expect(resultsDiv.textContent).not.toContain("Newest Housing Match");
  });

  it("does not let a late catalog decoration from an earlier search overwrite the newer search summary", async () => {
    const app = await bootApp("/?q=parks");
    const catalogReq = app.lastRequest("/api/catalog");
    const firstSearch = app.lastRequest("/api/search");

    firstSearch.resolveJson(
      makeSearchResponse({
        heading: "Parks Budget",
        snippet: "<<Parks>>.",
        matchingDocuments: 5,
        matchingJurisdictions: 2,
      }),
    );
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    queryInput.value = "transit";
    searchBtn.click();
    const secondSearch = app.lastRequest("/api/search");
    secondSearch.resolveJson(
      makeSearchResponse({
        heading: "Transit Master Plan",
        snippet: "<<Transit>>.",
        matchingDocuments: 1,
        matchingJurisdictions: 1,
      }),
    );
    await flushMicrotasks();

    catalogReq.resolveJson(makeCatalog());
    await flushMicrotasks();

    const matchedWhere = app.document.getElementById("matched-where");
    expect(matchedWhere?.textContent).toBe("1 city");
  });

  it("ignores a late search answer after returning to the catalog via home link or empty search", async () => {
    const app = await bootApp("/");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const homeLink = app.document.getElementById("home-link") as HTMLAnchorElement;
    const catalogDiv = app.document.getElementById("catalog") as HTMLDivElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "parks";
    searchBtn.click();
    const firstReq = app.lastRequest("/api/search");

    homeLink.click();
    await flushMicrotasks();
    expect(firstReq.signal?.aborted).toBe(true);
    expect(catalogDiv.textContent).toContain("42 documents");

    firstReq.resolveJson(makeSearchResponse({ heading: "Parks Budget", snippet: "<<Parks>>." }));
    await flushMicrotasks();
    expect(resultsDiv.innerHTML).toBe("");
    expect(catalogDiv.textContent).toContain("42 documents");

    queryInput.value = "transit";
    searchBtn.click();
    const secondReq = app.lastRequest("/api/search");

    queryInput.value = "";
    searchBtn.click();
    await flushMicrotasks();
    expect(secondReq.signal?.aborted).toBe(true);
    expect(app.window.location.pathname + app.window.location.search).toBe("/");

    secondReq.resolveJson(makeSearchResponse({ heading: "Transit Plan", snippet: "<<Transit>>." }));
    await flushMicrotasks();
    expect(resultsDiv.innerHTML).toBe("");
    expect(catalogDiv.textContent).toContain("42 documents");
  });

  it("ignores a late initial catalog render after the visitor starts a search", async () => {
    const app = await bootApp("/");
    const catalogReq = app.lastRequest("/api/catalog");

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const catalogDiv = app.document.getElementById("catalog") as HTMLDivElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "transit";
    searchBtn.click();
    const searchReq = app.lastRequest("/api/search");
    searchReq.resolveJson(makeSearchResponse({ heading: "Transit Plan", snippet: "<<Transit>>." }));
    await flushMicrotasks();

    catalogReq.resolveJson(makeCatalog());
    await flushMicrotasks();

    expect(catalogDiv.innerHTML).toBe("");
    expect(resultsDiv.textContent).toContain("Transit Plan");
  });

  it("prevents late search and late document answers from clobbering each other", async () => {
    const app = await bootApp("/?q=parks");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    const searchReq = app.lastRequest("/api/search");
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;
    const documentDiv = app.document.getElementById("document") as HTMLDivElement;

    app.window.history.pushState({}, "", "/doc/doc-99");
    app.window.dispatchEvent(new app.window.PopStateEvent("popstate"));
    const docReq = app.lastRequest("/api/documents/doc-99/pages");
    expect(searchReq.signal?.aborted).toBe(true);

    docReq.resolveJson(makeDocumentResponse("Council Agenda 99", "Budget review"));
    await flushMicrotasks();
    expect(documentDiv.textContent).toContain("Council Agenda 99");

    searchReq.resolveJson(makeSearchResponse({ heading: "Parks Budget", snippet: "<<Parks>>." }));
    await flushMicrotasks();
    expect(resultsDiv.innerHTML).toBe("");
    expect(documentDiv.textContent).toContain("Council Agenda 99");

    app.window.history.pushState({}, "", "/doc/doc-100");
    app.window.dispatchEvent(new app.window.PopStateEvent("popstate"));
    const slowDocReq = app.lastRequest("/api/documents/doc-100/pages");

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    queryInput.value = "water";
    searchBtn.click();
    const waterReq = app.lastRequest("/api/search");
    expect(slowDocReq.signal?.aborted).toBe(true);

    waterReq.resolveJson(makeSearchResponse({ heading: "Water Rates", snippet: "Clean <<water>>." }));
    await flushMicrotasks();

    slowDocReq.resolveJson(makeDocumentResponse("Slow Agenda 100", "Late pages"));
    await flushMicrotasks();
    expect(documentDiv.innerHTML).toBe("");
    expect(resultsDiv.textContent).toContain("Water Rates");
  });

  it("aborts and ignores a stale inline viewer fetch when opening another result card", async () => {
    const app = await bootApp("/?q=parks");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    const searchReq = app.lastRequest("/api/search");
    const response = makeSearchResponse({ heading: "Parks One", snippet: "<<Parks>> one", documentId: "doc-1" });
    const firstMatch = response.groups[0]!.matches[0]!;
    response.groups[0]!.matches.push({
      ...firstMatch,
      documentId: "doc-2",
      title: "Parks Two",
      heading: "Parks Two",
      snippet: "<<Parks>> two",
    });
    searchReq.resolveJson(response);
    await flushMicrotasks();

    const cards = app.document.querySelectorAll(".result");
    expect(cards.length).toBe(2);

    (cards[0] as HTMLElement).click();
    const firstViewerReq = app.lastRequest("/api/documents/doc-1/pages");
    expect(firstViewerReq.signal?.aborted).toBe(false);

    (cards[1] as HTMLElement).click();
    const secondViewerReq = app.lastRequest("/api/documents/doc-2/pages");
    expect(firstViewerReq.signal?.aborted).toBe(true);

    secondViewerReq.resolveJson(makeDocumentResponse("Parks Two", "Second card body"));
    await flushMicrotasks();

    firstViewerReq.resolveJson(makeDocumentResponse("Parks One", "First card body"));
    await flushMicrotasks();

    expect(cards[0]!.querySelector(".result-detail")).toBeNull();
    expect(cards[1]!.querySelector(".result-detail")?.textContent).toContain("Second card body");
  });

  it("handles browser AbortError cleanly without flashing an error on the newer search", async () => {
    const app = await bootApp("/", { rejectOnAbort: true });
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "parks";
    searchBtn.click();

    queryInput.value = "transit";
    searchBtn.click();
    await flushMicrotasks();

    expect(resultsDiv.textContent).toContain("Searching...");
    expect(resultsDiv.querySelector(".error")).toBeNull();

    const secondReq = app.lastRequest("/api/search");
    secondReq.resolveJson(makeSearchResponse({ heading: "Transit Master Plan", snippet: "Bus <<transit>>." }));
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("Transit Master Plan");
    expect(resultsDiv.querySelector(".error")).toBeNull();
  });

  it("ignores a late unfiltered search after filtering by city and after clearing filters", async () => {
    const app = await bootApp("/");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    await flushMicrotasks();

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;
    const catalogDiv = app.document.getElementById("catalog") as HTMLDivElement;

    queryInput.value = "parks";
    searchBtn.click();
    const allCitiesReq = app.lastRequest("/api/search");

    const rivertonBox = app.document.querySelector(
      '#agency-panel input[type="checkbox"][value="riverton"]',
    ) as HTMLInputElement;
    rivertonBox.checked = false;
    rivertonBox.dispatchEvent(new app.window.Event("change", { bubbles: true }));
    const oakridgeReq = app.lastRequest("/api/search");
    expect(oakridgeReq.url).toContain("jurisdiction=oakridge");
    expect(allCitiesReq.signal?.aborted).toBe(true);

    oakridgeReq.resolveJson(makeSearchResponse({ heading: "Oakridge Parks", snippet: "<<Parks>>." }));
    await flushMicrotasks();

    allCitiesReq.resolveJson(makeSearchResponse({ heading: "All Cities Parks", snippet: "<<Parks>>." }));
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("Oakridge Parks");
    expect(resultsDiv.textContent).not.toContain("All Cities Parks");

    queryInput.value = "";
    const clearBtn = app.document.getElementById("clear-filters") as HTMLButtonElement;
    clearBtn.click();
    await flushMicrotasks();
    expect(resultsDiv.innerHTML).toBe("");
    expect(catalogDiv.textContent).toContain("42 documents");
    expect(app.window.location.pathname + app.window.location.search).toBe("/");
  });

  it("ignores a late pagination answer after a newer search or popstate", async () => {
    const app = await bootApp("/?q=parks");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    app.lastRequest("/api/search").resolveJson(
      makeSearchResponse({ heading: "Parks Page 1", snippet: "<<Parks>> p1", totalGroups: 40, offset: 0 }),
    );
    await flushMicrotasks();

    const nextBtn = app.document.getElementById("next-btn") as HTMLButtonElement;
    nextBtn.click();
    const page2Req = app.lastRequest("/api/search");
    expect(page2Req.url).toContain("offset=20");

    const queryInput = app.document.getElementById("query") as HTMLInputElement;
    const searchBtn = app.document.getElementById("search-btn") as HTMLButtonElement;
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    queryInput.value = "water";
    searchBtn.click();
    const waterReq = app.lastRequest("/api/search");
    expect(page2Req.signal?.aborted).toBe(true);

    waterReq.resolveJson(makeSearchResponse({ heading: "Water Rates", snippet: "Clean <<water>>." }));
    await flushMicrotasks();

    page2Req.resolveJson(
      makeSearchResponse({ heading: "Parks Page 2", snippet: "<<Parks>> p2", totalGroups: 40, offset: 20 }),
    );
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("Water Rates");
    expect(resultsDiv.textContent).not.toContain("Parks Page 2");
  });

  it("ignores a late search answer after navigating to an invalid document address", async () => {
    const app = await bootApp("/?q=parks");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    const searchReq = app.lastRequest("/api/search");
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;
    const documentDiv = app.document.getElementById("document") as HTMLDivElement;

    app.window.history.pushState({}, "", "/doc/%E0%A4%A");
    app.window.dispatchEvent(new app.window.PopStateEvent("popstate"));
    expect(searchReq.signal?.aborted).toBe(true);
    expect(resultsDiv.innerHTML).toBe("");
    expect(documentDiv.textContent).toContain("Invalid document address");

    searchReq.resolveJson(makeSearchResponse({ heading: "Parks Budget", snippet: "<<Parks>>." }));
    await flushMicrotasks();
    expect(resultsDiv.innerHTML).toBe("");
    expect(documentDiv.textContent).toContain("Invalid document address");
  });

  it("shows the automatic-transcript notice above the text in both the inline viewer and full document view", async () => {
    const app = await bootApp("/?q=parks");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    app.lastRequest("/api/search").resolveJson(
      makeSearchResponse({ heading: "Oakridge Council — Transcript", snippet: "Discussed <<parks>>.", documentId: "doc-tx" }),
    );
    await flushMicrotasks();

    const expandBtn = app.document.querySelector(".expand-toggle") as HTMLButtonElement;
    expandBtn.click();
    app.lastRequest("/api/documents/doc-tx/pages").resolveJson({
      document: {
        id: "doc-tx",
        title: "Oakridge Council — Transcript",
        source: "https://example.invalid/watch/1",
        pageCount: 1,
        category: "oakridge.council.transcript",
        meetingDate: "2026-03-15",
        transcriptNotice: TRANSCRIPT_NOTICE,
      },
      pages: [{ pageNumber: 1, content: "[00:00:10] Welcome to the parks hearing." }],
      total: 1,
      offset: 0,
      limit: 5,
    });
    await flushMicrotasks();

    const inlineDetail = app.document.querySelector(".result-detail") as HTMLElement;
    const inlineNotice = inlineDetail.querySelector(".transcript-notice") as HTMLElement;
    const inlinePage = inlineDetail.querySelector(".page") as HTMLElement;
    expect(inlineNotice.textContent).toBe(TRANSCRIPT_NOTICE);
    expect(Boolean(inlineNotice.compareDocumentPosition(inlinePage) & app.window.Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    const readLink = inlineDetail.querySelector(".doc-link") as HTMLAnchorElement;
    readLink.click();
    app.lastRequest("/api/documents/doc-tx/pages").resolveJson({
      document: {
        id: "doc-tx",
        title: "Oakridge Council — Transcript",
        source: "https://example.invalid/watch/1",
        pageCount: 1,
        category: "oakridge.council.transcript",
        meetingDate: "2026-03-15",
        transcriptNotice: TRANSCRIPT_NOTICE,
      },
      pages: [{ pageNumber: 1, content: "[00:00:10] Welcome to the parks hearing." }],
      total: 1,
      offset: 0,
      limit: 10,
    });
    await flushMicrotasks();

    const docView = app.document.querySelector(".doc-view") as HTMLElement;
    const docNotice = docView.querySelector(".transcript-notice") as HTMLElement;
    const docPages = docView.querySelector("#doc-pages") as HTMLElement;
    expect(docNotice.textContent).toBe(TRANSCRIPT_NOTICE);
    expect(Boolean(docNotice.compareDocumentPosition(docPages) & app.window.Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    const app2 = await bootApp("/doc/doc-min");
    app2.lastRequest("/api/catalog").resolveJson(makeCatalog());
    app2.lastRequest("/api/documents/doc-min/pages").resolveJson({
      document: {
        id: "doc-min",
        title: "Oakridge Council — Minutes",
        source: "https://example.invalid/minutes.pdf",
        pageCount: 1,
        category: "oakridge.council.minutes",
        meetingDate: "2026-03-15",
        transcriptNotice: null,
      },
      pages: [{ pageNumber: 1, content: "Minutes of the meeting." }],
      total: 1,
      offset: 0,
      limit: 10,
    });
    await flushMicrotasks();
    expect(app2.document.querySelector(".transcript-notice")).toBeNull();
  });

  it("notes on the page when relevance ranks from the newest matches", async () => {
    const app = await bootApp("/?q=short+term+rental&sort=relevance");
    app.lastRequest("/api/catalog").resolveJson(makeCatalog());
    const resultsDiv = app.document.getElementById("results") as HTMLDivElement;

    app.lastRequest("/api/search").resolveJson(
      makeSearchResponse({
        heading: "Short Term Rental Rules",
        snippet: "<<Short>> <<term>> <<rental>> rules.",
        sort: "relevance",
        matchingDocuments: 120,
        matchingDocumentsCapped: true,
        matchingJurisdictions: 12,
      }),
    );
    await flushMicrotasks();
    expect(resultsDiv.textContent).toContain("120+ documents");
    expect(resultsDiv.textContent).toContain("ranked from newest matches");
  });
});
