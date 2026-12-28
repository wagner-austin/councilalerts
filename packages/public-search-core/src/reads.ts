import type {
  Document,
  DocumentCategoryLink,
  DocumentPage,
  DocumentRedirect,
  PublicPoolCatalogCounts,
  PublicPoolSearchResult,
  PublicSearchSort,
} from "@councilalerts/db";
import type { LogFn, PaginatedQueryResult } from "@councilalerts/shared";

import type { PublicSearchDeadline } from "./public-search/deadline.js";

export interface PublicSearchReads<Pool> {

  readonly getPool: () => Pool;

  readonly embedQuery: (text: string) => Promise<string | undefined>;

  readonly searchPublicPool: (
    pool: Pool,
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
  ) => Promise<PublicPoolSearchResult>;

  readonly queryWordsAllDropped: (
    pool: Pool,
    tsquery: string,
  ) => Promise<boolean>;

  readonly catalogPublicPool: (
    pool: Pool,
    allowedCategories: readonly string[],
    floorDate: string,
  ) => Promise<PublicPoolCatalogCounts>;

  readonly listCategoryLinks: (
    pool: Pool,
    documentIds: readonly string[],
  ) => Promise<readonly DocumentCategoryLink[]>;

  readonly readDocumentPages: (
    pool: Pool,
    documentId: string,
    offset: number,
    limit: number,
  ) => Promise<PaginatedQueryResult<DocumentPage>>;

  readonly getDocumentById: (
    pool: Pool,
    documentId: string,
  ) => Promise<Document | undefined>;

  readonly getDocumentRedirect: (
    pool: Pool,
    documentId: string,
  ) => Promise<DocumentRedirect | undefined>;

  readonly log: LogFn;
}
