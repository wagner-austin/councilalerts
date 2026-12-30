import type { MeetingType } from "@councilalerts/public-portal";

export enum PublicSearchSort {
  Relevance = "relevance",
  Date = "date",
}

export enum MeetingLinkRole {
  Agenda = "agenda",
  Minutes = "minutes",
  Transcript = "transcript",
  Attachment = "attachment",
}

export interface MeetingLinkAgendaItem {
  readonly id: number;
  readonly number: string | null;
  readonly title: string;
}

export interface MeetingSummary {
  readonly meetingId: number;
  readonly date: string;
  readonly meetingType: MeetingType;
  readonly meetingName: string;
  readonly jurisdiction: string;
  readonly body: string;
  readonly agendaUrl: string | null;
  readonly videoUrl: string | null;
}

export interface MeetingLink extends MeetingSummary {
  readonly role: MeetingLinkRole;
  readonly agendaItem: MeetingLinkAgendaItem | null;
}

export interface Document {
  readonly id: string;
  readonly tenantId: string;
  readonly title: string;
  readonly source: string;
  readonly pageCount: number;
  readonly format: string;
  readonly category: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly contentHash: string;
  readonly createdAt: Date;
  readonly meetingDate: string | null;
}

export interface DocumentPage {
  readonly id: string;
  readonly documentId: string;
  readonly pageNumber: number;
  readonly content: string;
}

export interface DocumentCategoryLink {
  readonly documentId: string;
  readonly category: string;
}

export interface DocumentRedirect {
  readonly documentId: string;
  readonly canonicalId: string | undefined;
  readonly deletedAt: string;
  readonly reason: string;
}

export interface SearchHit {
  readonly title: string;
  readonly documentId: string;
  readonly pageNumber: number;
  readonly snippet: string;
  readonly rank: number;
  readonly category: string;
  readonly source: string;
  readonly firstPageTimestamp: string;
  readonly deepLinkSeconds: number | null;
  readonly meetingDate: string | null;
  readonly meetingLinks: readonly MeetingLink[];
}

export interface PublicSearchMatch extends SearchHit {
  readonly homeMeetingId: number | null;
  readonly groupMatchCount: number;
  readonly matchingPages: readonly number[];
  readonly matchingPageCount: number;
}

export interface PublicSearchGroup {
  readonly homeMeetingId: number | null;
  readonly matchCount: number;
  readonly matches: readonly [PublicSearchMatch, ...PublicSearchMatch[]];
}

export interface PublicPoolSearchResult {
  readonly rows: readonly PublicSearchMatch[];
  readonly total: number;
  readonly totalGroups: number;
  readonly matchingDocuments: number;
  readonly matchingDocumentsCapped?: boolean;
  readonly matchingJurisdictions: number;
}

export interface PublicPoolCategoryCount {
  readonly category: string;
  readonly documents: number;
  readonly oldestMeetingDate: string;
  readonly newestMeetingDate: string;
  readonly lastIngestedAt: string;
}

export interface PublicPoolDistinctCount {
  readonly jurisdiction: string | null;
  readonly body: string | null;
  readonly documents: number;
}

export interface PublicPoolCatalogCounts {
  readonly categories: readonly PublicPoolCategoryCount[];
  readonly distinct: readonly PublicPoolDistinctCount[];
}

export const STATEMENT_TIMEOUT_MESSAGE: string =
  "canceling statement due to statement timeout";

export function isStatementTimeoutFailure(failure: string): boolean {
  return failure.includes(STATEMENT_TIMEOUT_MESSAGE);
}

interface GroupInProgress {
  readonly homeMeetingId: number | null;
  readonly matchCount: number;
  readonly first: PublicSearchMatch;
  readonly rest: PublicSearchMatch[];
}

function groupKey(match: PublicSearchMatch): string {
  return match.homeMeetingId === null
    ? `document ${match.documentId}`
    : `meeting ${String(match.homeMeetingId)}`;
}

export function groupPublicSearchMatches(
  matches: readonly PublicSearchMatch[],
): readonly PublicSearchGroup[] {
  const groups: GroupInProgress[] = [];
  const groupByKey = new Map<string, GroupInProgress>();
  let openKey: string | null = null;
  for (const match of matches) {
    const key = groupKey(match);
    let group = groupByKey.get(key);
    if (group === undefined) {
      group = {
        homeMeetingId: match.homeMeetingId,
        matchCount: match.groupMatchCount,
        first: match,
        rest: [],
      };
      groupByKey.set(key, group);
      groups.push(group);
    } else {
      if (key !== openKey) {
        throw new Error(`search group ${key} returned its matches apart`);
      }
      if (group.matchCount !== match.groupMatchCount) {
        throw new Error(
          `search group ${key} is counted ${String(group.matchCount)} and ${String(match.groupMatchCount)}`,
        );
      }
      group.rest.push(match);
    }
    const shown = 1 + group.rest.length;
    if (shown > match.groupMatchCount) {
      throw new Error(
        `search group ${key} shows ${String(shown)} of ${String(match.groupMatchCount)} matches`,
      );
    }
    openKey = key;
  }
  return groups.map(
    (group): PublicSearchGroup => ({
      homeMeetingId: group.homeMeetingId,
      matchCount: group.matchCount,
      matches: [group.first, ...group.rest],
    }),
  );
}
