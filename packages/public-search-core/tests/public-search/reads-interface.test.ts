import { describe, expect, it } from "vitest";
import type { PublicSearchMatch } from "@councilalerts/db";

import { handlePublicSearch } from "../../src/public-search.js";
import { startPublicSearchDeadline } from "../../src/public-search/deadline.js";
import type { PublicSearchReads } from "../../src/reads.js";

const ROUTE_WIRE_FIXTURE_HIT: PublicSearchMatch = {
  title: "Test Doc",
  documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  pageNumber: 1,
  snippet: "<<test>> result",
  rank: 0.5,
  category: "test.body.attachment",
  source: "https://example.com/doc.pdf",
  firstPageTimestamp: "00:00:00",
  deepLinkSeconds: null,
  meetingDate: null,
  meetingLinks: [],
  homeMeetingId: null,
  groupMatchCount: 1,
  matchingPages: [1],
  matchingPageCount: 1,
};

describe("PublicSearchReads<string> with handlePublicSearch", () => {
  it("forwards the string pool handle and returns the exact route-fixture groups", async () => {
    const seenPools: string[] = [];
    const logged: string[] = [];
    const unused = (): never => {
      throw new Error("read hook not expected in handlePublicSearch");
    };
    const reads: PublicSearchReads<string> = {
      getPool: (): string => "fake-string-pool",
      embedQuery: async (): Promise<string | undefined> => "[0.1,0.2,0.3]",
      searchPublicPool: async (pool: string) => {
        seenPools.push(`search:${pool}`);
        return {
          rows: [ROUTE_WIRE_FIXTURE_HIT],
          total: 1,
          totalGroups: 1,
          matchingDocuments: 1,
          matchingJurisdictions: 1,
        };
      },
      queryWordsAllDropped: async (): Promise<boolean> => false,
      catalogPublicPool: unused,
      listCategoryLinks: async (pool: string) => {
        seenPools.push(`links:${pool}`);
        return [];
      },
      readDocumentPages: unused,
      getDocumentById: unused,
      getDocumentRedirect: unused,
      log: (line: string): void => {
        logged.push(line);
      },
    };

    const outcome = await handlePublicSearch(
      reads,
      startPublicSearchDeadline(20_000),
      {
        query: "test",
        offset: 0,
        limit: 20,
        meetingDateOverride: undefined,
        docTypeOverride: undefined,
        jurisdictionsOverride: undefined,
        bodyOverride: undefined,
        sortOverride: undefined,
      },
    );

    expect(seenPools).toStrictEqual(["search:fake-string-pool", "links:fake-string-pool"]);
    expect(outcome.response.groups).toHaveLength(1);
    const [group] = outcome.response.groups;
    if (group === undefined) throw new Error("expected one group");
    expect([group.meeting, group.matchCount, group.moreMatches]).toStrictEqual([null, 1, 0]);
    expect(group.matches.map((match) => match.documentId)).toStrictEqual([
      "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    ]);
    expect([outcome.response.totalGroups, outcome.response.totalMatches]).toStrictEqual([1, 1]);
    expect(logged).toHaveLength(1);
  });
});
