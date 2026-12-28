import type {
  Document,
  DocumentCategoryLink,
  DocumentPage,
  DocumentRedirect,
  PublicPoolCatalogCounts,
  PublicPoolSearchResult,
  PublicSearchMatch,
  PublicSearchSort,
} from "@councilalerts/db";
import type {
  PaginatedQueryResult,
} from "@councilalerts/shared";
import {
  PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS,
} from "@councilalerts/shared";
import {
  startPublicSearchDeadline,
} from "../../src/public-search/deadline.js";
import type {
  PublicSearchDeadline,
} from "../../src/public-search/deadline.js";
import type {
  PublicSearchReads,
} from "../../src/reads.js";
import type {
  PublicSearchParams,
} from "../../src/public-search-types.js";
import type {
  PublicSearchHitJson,
  PublicSearchResponseJson,
} from "../../src/public-search-types/hits.js";

export function productionDeadline(): PublicSearchDeadline {
  return startPublicSearchDeadline(PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS);
}

export async function sleep(ms: number): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function makeSearchHit(overrides?: Partial<PublicSearchMatch>): PublicSearchMatch {
  return {
    title: "City Budget",
    documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    pageNumber: 1,
    snippet: "<<budget>> overview",
    rank: 0.5,
    category: "gardengrove.council.agenda",
    source: "https://example.com/budget.pdf",
    firstPageTimestamp: "00:00:00",
    deepLinkSeconds: null,
    meetingDate: null,
    meetingLinks: [],
    homeMeetingId: null,
    groupMatchCount: 1,
    matchingPages: [1],
    matchingPageCount: 1,
    ...overrides,
  };
}

export function makeDocument(overrides?: Partial<Document>): Document {
  return {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    tenantId: "00000000-0000-0000-00ca-000000000001",
    title: "City Budget",
    source: "https://example.com/budget.pdf",
    pageCount: 10,
    format: "pdf",

    category: "gardengrove.council.agenda",
    metadata: {},
    contentHash: "abc123",
    createdAt: new Date("2025-01-01"),
    meetingDate: "2025-06-10",
    ...overrides,
  };
}

export function makeDocumentPage(overrides?: Partial<DocumentPage>): DocumentPage {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    pageNumber: 1,
    content: "Page content here",
    ...overrides,
  };
}

export interface CallRecord {
  readonly tsquery?: string;
  readonly embedding?: string | undefined;
  readonly documentId?: string;
  readonly offset: number;
  readonly limit: number;
  readonly meetingDate?: string | undefined;
  readonly categoryPattern?: string | undefined;
  readonly jurisdictions?: readonly string[] | undefined;
  readonly bodyPattern?: string | undefined;

  readonly allowedCategories?: readonly string[];

  readonly floorDate?: string;

  readonly statementTimeoutMs?: number;

  readonly sort?: PublicSearchSort;
}

export function shownMatches(response: PublicSearchResponseJson): readonly PublicSearchHitJson[] {
  return response.groups.flatMap((group) => group.matches);
}

export const NOT_SET = Symbol("not-set");

export function buildFakeHooks(options?: {
  readonly searchResults?: readonly PublicSearchMatch[];

  readonly searchTotal?: number;

  readonly searchGroups?: number;
  readonly pageResults?: readonly DocumentPage[];
  readonly pageTotal?: number;
  readonly document?: Document | typeof NOT_SET;

  readonly documentsById?: ReadonlyMap<string, Document>;

  readonly redirect?: DocumentRedirect;
  readonly embeddingResult?: string | typeof NOT_SET;

  readonly embedSleepMs?: number;
  readonly searchSleepMs?: number;

  readonly links?: readonly DocumentCategoryLink[];

  readonly catalog?: PublicPoolCatalogCounts;

  readonly searchResponder?: (call: CallRecord) => PublicPoolSearchResult;

  readonly searchJurisdictions?: number;

  readonly wordsAllDropped?: boolean;
}): {
  readonly hooks: PublicSearchReads<string>;
  readonly calls: CallRecord[];

  readonly droppedCalls: string[];

  readonly linkCalls: (readonly string[])[];
  readonly logLines: string[];

  readonly embedCalls: string[];

  readonly embedsFinished: string[];
} {
  const calls: CallRecord[] = [];
  const droppedCalls: string[] = [];
  const linkCalls: (readonly string[])[] = [];
  const logLines: string[] = [];
  const embedCalls: string[] = [];
  const embedsFinished: string[] = [];
  const hooks: PublicSearchReads<string> = {
    getPool: (): string => "test-pool",
    embedQuery: async (text: string): Promise<string | undefined> => {
      embedCalls.push(text);
      await sleep(options?.embedSleepMs ?? 0);
      embedsFinished.push(text);
      if (options?.embeddingResult === NOT_SET) return undefined;
      if (typeof options?.embeddingResult === "string") return options.embeddingResult;
      return "[0.1,0.2,0.3]";
    },
    catalogPublicPool: async (
      _pool: string,
      allowedCategories: readonly string[],
      floorDate: string,
    ): Promise<PublicPoolCatalogCounts> => {
      calls.push({ offset: 0, limit: 0, allowedCategories, floorDate });
      return options?.catalog ?? { categories: [], distinct: [] };
    },
    listCategoryLinks: async (
      _pool: string,
      documentIds: readonly string[],
    ): Promise<readonly DocumentCategoryLink[]> => {
      linkCalls.push(documentIds);
      return options?.links ?? [];
    },
    searchPublicPool: async (
      _pool: string,
      tsquery: string,
      queryEmbedding: string | undefined,
      limit: number,
      offset: number,
      meetingDate: string | undefined,
      categoryPattern: string | undefined,
      jurisdictions: readonly string[] | undefined,
      bodyPattern: string | undefined,
      allowedCategories: readonly string[],
      floorDate: string,
      sort: PublicSearchSort,
      deadline: PublicSearchDeadline,
    ): Promise<PublicPoolSearchResult> => {
      const statementTimeoutMs = deadline.statementTimeoutMs();
      const call: CallRecord = {
        tsquery,
        embedding: queryEmbedding,
        offset,
        limit,
        meetingDate,
        categoryPattern,
        jurisdictions,
        bodyPattern,
        allowedCategories,
        floorDate,
        statementTimeoutMs,
        sort,
      };
      calls.push(call);
      await sleep(options?.searchSleepMs ?? 0);
      const responder = options?.searchResponder;
      if (responder !== undefined) {
        const answer = responder(call);
        return {
          rows: [...answer.rows],
          total: answer.total,
          totalGroups: answer.totalGroups,
          matchingDocuments: answer.matchingDocuments,
          matchingJurisdictions: answer.matchingJurisdictions,
        };
      }
      const total = options?.searchTotal ?? 1;
      return {
        rows: [...(options?.searchResults ?? [makeSearchHit()])],
        total,
        totalGroups: options?.searchGroups ?? total,
        matchingDocuments: total,
        matchingJurisdictions: options?.searchJurisdictions ?? 1,
      };
    },
    queryWordsAllDropped: async (
      _pool: string,
      tsquery: string,
    ): Promise<boolean> => {
      droppedCalls.push(tsquery);
      return options?.wordsAllDropped ?? false;
    },
    readDocumentPages: async (
      _pool: string,
      documentId: string,
      offset: number,
      limit: number,
    ): Promise<PaginatedQueryResult<DocumentPage>> => {
      calls.push({ documentId, offset, limit });
      return {
        rows: [...(options?.pageResults ?? [makeDocumentPage()])],
        total: options?.pageTotal ?? 1,
      };
    },
    getDocumentById: async (
      _pool: string,
      documentId: string,
    ): Promise<Document | undefined> => {
      calls.push({ documentId, offset: 0, limit: 0 });
      if (options?.documentsById !== undefined) {
        return options.documentsById.get(documentId);
      }
      if (options?.document === NOT_SET) return undefined;
      if (options?.document !== undefined) return options.document;
      return makeDocument();
    },
    getDocumentRedirect: async (
      _pool: string,
      documentId: string,
    ): Promise<DocumentRedirect | undefined> => {
      calls.push({ documentId, offset: -1, limit: -1 });
      return options?.redirect;
    },
    log: (line: string): void => {
      logLines.push(line);
    },
  };
  return {
    hooks,
    calls,
    droppedCalls,
    linkCalls,
    logLines,
    embedCalls,
    embedsFinished,
  };
}

export function zeroWhenFaceted(call: CallRecord): PublicPoolSearchResult {
  const faceted =
    call.categoryPattern !== undefined ||
    call.jurisdictions !== undefined ||
    call.bodyPattern !== undefined;
  if (faceted) return { rows: [], total: 0, totalGroups: 0, matchingDocuments: 0, matchingJurisdictions: 0 };
  return { rows: [makeSearchHit()], total: 7, totalGroups: 7, matchingDocuments: 7, matchingJurisdictions: 3 };
}

export function searchParams(
  fields: {
    readonly query: string;
    readonly meetingDateOverride?: string;
    readonly docTypeOverride?: string;
    readonly jurisdictionsOverride?: readonly string[];
    readonly bodyOverride?: string;
    readonly sortOverride?: PublicSearchSort;
  },
): PublicSearchParams {
  return {
    query: fields.query,
    offset: 0,
    limit: 20,
    meetingDateOverride: fields.meetingDateOverride,
    docTypeOverride: fields.docTypeOverride,
    jurisdictionsOverride: fields.jurisdictionsOverride,
    bodyOverride: fields.bodyOverride,
    sortOverride: fields.sortOverride,
  };
}
