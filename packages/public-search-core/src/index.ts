export {
  DEFAULT_PAGE_LIMIT,
  DEFAULT_SEARCH_LIMIT,
  MAX_PAGE_LIMIT,
  MAX_SEARCH_LIMIT,
  decodePublicDocumentPagesParams,
  decodePublicSearchParams,
  decodeSlugList,
} from "./public-search-types.js";
export type {
  PublicDocumentPagesParams,
  PublicSearchParams,
} from "./public-search-types.js";

export {
  earlierDate,
  laterDate,
} from "./public-search-types/catalog.js";
export type {
  PublicCatalogBodyJson,
  PublicCatalogCategoryJson,
  PublicCatalogJurisdictionJson,
  PublicCatalogKindJson,
  PublicCatalogResponseJson,
} from "./public-search-types/catalog.js";

export {
  encodePublicDocument,
  encodePublicDocumentPage,
  encodePublicDocumentPagesResponse,
} from "./public-search-types/documents.js";
export type {
  PublicDocumentJson,
  PublicDocumentPageJson,
  PublicDocumentPagesResponseJson,
} from "./public-search-types/documents.js";

export {
  MEETING_TYPE_LABELS,
  encodeHomeMeeting,
  encodeMatchPlacement,
} from "./public-search-types/groups.js";
export type {
  PublicSearchMatchPlacementJson,
  PublicSearchMeetingJson,
} from "./public-search-types/groups.js";

export {
  agendaUrlOnMeetingDate,
  encodeAlsoFiledUnder,
  encodePublicSearchHit,
  encodePublicSearchResponse,
} from "./public-search-types/hits.js";
export type {
  PublicFiledUnderJson,
  PublicSearchAnswer,
  PublicSearchGroupJson,
  PublicSearchHitJson,
  PublicSearchResponseJson,
} from "./public-search-types/hits.js";

export {
  reflowSnippet,
} from "./public-search-types/snippet-reflow.js";

export {
  canRelax,
  hasAnyFacet,
  jurisdictionCoverageNotice,
  relaxFacets,
  resolveFacets,
} from "./public-search/facets.js";
export type {
  ResolvedFacets,
} from "./public-search/facets.js";

export type {
  PublicSearchReads,
} from "./reads.js";

export {
  startPublicSearchDeadline,
} from "./public-search/deadline.js";
export type {
  PublicSearchDeadline,
} from "./public-search/deadline.js";

export {
  PUBLIC_SEARCH_TIMEOUT_CODE,
  PUBLIC_SEARCH_TIMEOUT_STATUS,
  PublicSearchTimeoutError,
  encodePublicSearchTimeout,
  publicSearchTimeoutMessage,
  renderSearchTimeoutHtml,
  throwPublicSearchFailure,
} from "./public-search/timeout.js";

export {
  renderSearchResultsHtml,
} from "./public-search-ssr-page.js";

export {
  handlePublicSearch,
} from "./public-search.js";
export type {
  PublicSearchOutcome,
} from "./public-search.js";

export {
  handlePublicDocumentPages,
} from "./public-search/documents.js";

export {
  buildPublicCatalog,
  handlePublicCatalog,
} from "./public-search/catalog.js";

export {
  _emitSearchTimeoutLog,
} from "./public-search/latency.js";

export {
  PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS,
  formatErrorChain,
  listPageFields,
} from "@councilalerts/shared";

export {
  SCORECARD_FLOOR_DATE,
} from "@councilalerts/civic-sources";

export {
  PublicSearchSort,
} from "@councilalerts/db";

export {
  decodeArchiveCatalogCounts,
  decodeArchiveCategoryLinks,
  decodeArchiveDocument,
  decodeArchiveDocumentPages,
  decodeArchiveDocumentRedirect,
  decodeArchiveSearchResult,
  decodeArchiveWordsAllDropped,
} from "./row-decoders.js";
export type {
  ArchiveRawRow,
} from "./row-decoders.js";
