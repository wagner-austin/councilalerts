import { isServablePortalCategory } from "@councilalerts/public-portal";
import { resolveCategoryLabels, splitDocumentTitle } from "@councilalerts/shared";
import { groupPublicSearchMatches } from "../archive-types.js";
import type {
  DocumentCategoryLink,
  MeetingLink,
  PublicSearchMatch,
  PublicSearchSort,
  SearchHit,
} from "../archive-types.js";
import { encodeHomeMeeting, encodeMatchPlacement } from "./groups.js";
import type { PublicSearchMatchPlacementJson, PublicSearchMeetingJson } from "./groups.js";
import { reflowSnippet } from "./snippet-reflow.js";

export interface PublicFiledUnderJson {
  readonly category: string;
  readonly jurisdictionLabel: string;
  readonly bodyLabel: string;
  readonly docTypeLabel: string;
}

export interface PublicSearchHitJson extends PublicSearchMatchPlacementJson {

  readonly title: string;

  readonly heading: string;

  readonly agendaItem: string | null;
  readonly documentId: string;
  readonly pageNumber: number;

  readonly snippet: string;
  readonly rank: number;
  readonly category: string;
  readonly source: string;

  readonly firstPageTimestamp: string;

  readonly deepLinkSeconds: number | null;

  readonly meetingDate: string | null;

  readonly meetingAgendaUrl: string | null;

  readonly meetings: readonly MeetingLink[];

  readonly jurisdictionLabel: string;

  readonly bodyLabel: string;

  readonly docTypeLabel: string;

  readonly alsoFiledUnder: readonly PublicFiledUnderJson[];
}

export interface PublicSearchGroupJson {

  readonly meeting: PublicSearchMeetingJson | null;

  readonly matchCount: number;

  readonly moreMatches: number;

  readonly matches: readonly PublicSearchHitJson[];
}

export interface PublicSearchResponseJson {

  readonly coverageNotice: string | null;

  readonly groups: readonly PublicSearchGroupJson[];

  readonly totalGroups: number;

  readonly totalMatches: number;

  readonly matchingDocuments: number;

  readonly matchingDocumentsCapped?: boolean;

  readonly matchingJurisdictions: number;

  readonly sort: PublicSearchSort;

  readonly wordsTooCommon: boolean;
  readonly offset: number;
  readonly limit: number;

  readonly relaxedFacets: readonly string[];
}

export function encodeAlsoFiledUnder(
  hit: SearchHit,
  linkedCategories: readonly string[],
): readonly PublicFiledUnderJson[] {
  return linkedCategories
    .filter((category) => category !== hit.category && isServablePortalCategory(category))
    .map((category) => ({ category, ...resolveCategoryLabels(category) }));
}

export function agendaUrlOnMeetingDate(
  meetingDate: string | null,
  meetings: readonly MeetingLink[],
): string | null {
  for (const link of meetings) {
    if (link.date === meetingDate && link.agendaUrl !== null) return link.agendaUrl;
  }
  return null;
}

export function encodePublicSearchHit(
  hit: PublicSearchMatch,
  linkedCategories: readonly string[],
): PublicSearchHitJson {
  const labels = resolveCategoryLabels(hit.category);
  const parts = splitDocumentTitle(hit.title, hit.category, hit.meetingDate);
  return {
    title: hit.title,
    heading: parts.heading,
    agendaItem: parts.agendaItem,
    documentId: hit.documentId,
    pageNumber: hit.pageNumber,
    snippet: reflowSnippet(hit.snippet),
    rank: Math.round(hit.rank * 10000) / 10000,
    category: hit.category,
    source: hit.source,
    firstPageTimestamp: hit.firstPageTimestamp,
    deepLinkSeconds: hit.deepLinkSeconds,
    meetingDate: hit.meetingDate,
    meetingAgendaUrl: agendaUrlOnMeetingDate(hit.meetingDate, hit.meetingLinks),
    meetings: hit.meetingLinks,
    jurisdictionLabel: labels.jurisdictionLabel,
    bodyLabel: labels.bodyLabel,
    docTypeLabel: labels.docTypeLabel,
    alsoFiledUnder: encodeAlsoFiledUnder(hit, linkedCategories),
    ...encodeMatchPlacement(hit),
  };
}

function groupLinksByDocument(
  links: readonly DocumentCategoryLink[],
): ReadonlyMap<string, readonly string[]> {
  const grouped = new Map<string, string[]>();
  for (const link of links) {
    const existing = grouped.get(link.documentId);
    if (existing === undefined) {
      grouped.set(link.documentId, [link.category]);
    } else {
      existing.push(link.category);
    }
  }
  return grouped;
}

export interface PublicSearchAnswer {

  readonly coverageNotice: string | null;

  readonly totalGroups: number;

  readonly totalMatches: number;

  readonly matchingDocuments: number;

  readonly matchingDocumentsCapped?: boolean;

  readonly matchingJurisdictions: number;
  readonly sort: PublicSearchSort;
  readonly wordsTooCommon: boolean;
}

export function encodePublicSearchResponse(
  matches: readonly PublicSearchMatch[],
  answer: PublicSearchAnswer,
  offset: number,
  limit: number,
  relaxedFacets: readonly string[],
  links: readonly DocumentCategoryLink[],
): PublicSearchResponseJson {
  const linksByDocument = groupLinksByDocument(links);
  return {
    groups: groupPublicSearchMatches(matches).map((group) => ({

      meeting: encodeHomeMeeting(group.matches[0]),
      matchCount: group.matchCount,
      moreMatches: group.matchCount - group.matches.length,
      matches: group.matches.map((hit) =>
        encodePublicSearchHit(hit, linksByDocument.get(hit.documentId) ?? []),
      ),
    })),
    totalGroups: answer.totalGroups,
    totalMatches: answer.totalMatches,
    matchingDocuments: answer.matchingDocuments,
    ...(answer.matchingDocumentsCapped === true ? { matchingDocumentsCapped: true } : {}),
    matchingJurisdictions: answer.matchingJurisdictions,
    sort: answer.sort,
    wordsTooCommon: answer.wordsTooCommon,
    coverageNotice: answer.coverageNotice,
    offset,
    limit,
    relaxedFacets,
  };
}
