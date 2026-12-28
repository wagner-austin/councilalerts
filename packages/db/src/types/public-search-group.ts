import {
  requireArrayOf,
  requireBigIntCount,
  requirePositiveInteger,
} from "@councilalerts/shared";

import { decodeSearchHit } from "./search-hit.js";
import type { RawSearchHitRow, SearchHit } from "./search-hit.js";

export interface RawPublicSearchMatchRow extends RawSearchHitRow {

  readonly home_meeting_id: unknown;

  readonly group_match_count: unknown;

  readonly matching_pages: unknown;

  readonly matching_page_count: unknown;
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

interface GroupInProgress {
  readonly homeMeetingId: number | null;
  readonly matchCount: number;
  readonly first: PublicSearchMatch;
  readonly rest: PublicSearchMatch[];
}

export function decodePublicSearchMatch(row: RawPublicSearchMatchRow): PublicSearchMatch {
  const hit = decodeSearchHit(row);
  const homeMeetingId = row.home_meeting_id === null
    ? null
    : requirePositiveInteger(row.home_meeting_id, "search.home_meeting_id");
  if (homeMeetingId === null && hit.meetingLinks.length > 0) {
    throw new Error(
      `search.home_meeting_id is null for a hit linked to ${String(hit.meetingLinks.length)} meeting(s)`,
    );
  }
  if (homeMeetingId !== null && !hit.meetingLinks.some((link) => link.meetingId === homeMeetingId)) {
    throw new Error(
      `search.home_meeting_id ${String(homeMeetingId)} is not one of the hit's meeting links`,
    );
  }
  const matchingPages = requireArrayOf(row.matching_pages, "search.matching_pages", requirePositiveInteger);
  const matchingPageCount = requireBigIntCount(row.matching_page_count, "search.matching_page_count");
  if (matchingPages.length > matchingPageCount) {
    throw new Error(
      `search.matching_pages lists ${String(matchingPages.length)} pages of ${String(matchingPageCount)} matching`,
    );
  }
  const groupMatchCount = requireBigIntCount(row.group_match_count, "search.group_match_count");
  if (groupMatchCount === 0) {
    throw new Error("search.group_match_count must count at least the match it is on, got 0");
  }
  return { ...hit, homeMeetingId, groupMatchCount, matchingPages, matchingPageCount };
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
      group = { homeMeetingId: match.homeMeetingId, matchCount: match.groupMatchCount, first: match, rest: [] };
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
  return groups.map((group): PublicSearchGroup => ({
    homeMeetingId: group.homeMeetingId,
    matchCount: group.matchCount,
    matches: [group.first, ...group.rest],
  }));
}
