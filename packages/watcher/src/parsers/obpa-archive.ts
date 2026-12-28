import { buildObpaDateWindows } from "../clients/onbase/date-windows.js";
import type { OnBaseAdvancedSearchHit, OnBaseKeywordValue } from "../clients/onbase/advanced.js";
import type { OnBaseClient } from "../clients/onbase/client.js";
import { mapBoundedConcurrency } from "../bounded-concurrency.js";
import { joinIsoDate, requireMatchGroup } from "@councilalerts/shared";

export const OBPA_WINDOW_CONCURRENCY = 4;

export interface ObpaSweep {
  readonly docTypeId: number;

  readonly searchText: string;

  readonly agency: string | undefined;
}

function keywordsFor(agency: string | undefined): readonly OnBaseKeywordValue[] {
  if (agency === undefined) return [];
  return [
    { id: "108", value: agency, operator: "=" }, // AGENCY
    { id: "105", value: "", operator: "=" }, // MEETING DATE
    { id: "103", value: "", operator: "=" }, // ITEM #
    { id: "276", value: "", operator: "=" }, // Box ID #
  ];
}

export async function sweepObpaArchive(
  client: Pick<OnBaseClient, "advancedSearch">,
  sweep: ObpaSweep,
  currentYear: number,
): Promise<readonly OnBaseAdvancedSearchHit[]> {
  const keywords = keywordsFor(sweep.agency);
  const windowHits = await mapBoundedConcurrency(
    buildObpaDateWindows(currentYear),
    OBPA_WINDOW_CONCURRENCY,
    (window) =>
      client.advancedSearch({
        searchText: sweep.searchText,
        fromDate: window.fromDate,
        toDate: window.toDate,
        docTypeId: sweep.docTypeId,
        keywords,
        queryLimit: 0,
      }),
  );

  const byName = new Map<string, OnBaseAdvancedSearchHit>();
  for (const hit of windowHits.flat()) {
    if (!byName.has(hit.name)) byName.set(hit.name, hit);
  }
  return [...byName.values()];
}

export function obpaDownloadUrl(baseUrl: string, documentId: string): string {
  return `${baseUrl}/OnBase/api/Document/${encodeURIComponent(documentId)}/?ViewerMode=Native&ForceDownload=true`;
}

export function obpaPrintedDate(pattern: RegExp, name: string): string {
  const match = pattern.exec(name);
  if (match === null) return "";
  return joinIsoDate(requireMatchGroup(match, 3), requireMatchGroup(match, 1), requireMatchGroup(match, 2));
}
