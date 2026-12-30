import { MeetingType } from "@councilalerts/public-portal";
import { PublicSearchSort } from "../../src/archive-types.js";
import type { MeetingLink, PublicSearchMatch } from "../../src/archive-types.js";
import { describe, expect, it } from "vitest";

import {
  MEETING_TYPE_LABELS,
  encodeHomeMeeting,
  encodeMatchPlacement,
} from "../../src/public-search-types/groups.js";
import { encodePublicSearchResponse } from "../../src/public-search-types/hits.js";
import type { PublicSearchAnswer } from "../../src/public-search-types/hits.js";
import { FULLERTON_MINUTES_LINKS, makeSearchHit } from "./_harness.js";

const [JAN7, JAN21] = FULLERTON_MINUTES_LINKS;

const MINUTES: PublicSearchMatch = makeSearchHit({
  documentId: "de12a4f1-0000-4000-8000-000000000001",
  category: "fullerton.council.minutes",
  meetingDate: "2025-01-07",
  meetingLinks: FULLERTON_MINUTES_LINKS,
  homeMeetingId: 48742,
  matchingPages: [2, 5],
  matchingPageCount: 2,
});

const ANSWER: PublicSearchAnswer = {
  coverageNotice: null,
  totalGroups: 0,
  totalMatches: 0,
  matchingDocuments: 0,
  matchingJurisdictions: 0,
  sort: PublicSearchSort.Relevance,
  wordsTooCommon: false,
};

describe("encodeHomeMeeting", () => {
  it("names the home meeting with its labels, from the home link and not the other", () => {
    expect(encodeHomeMeeting(MINUTES)).toStrictEqual({
      meetingId: 48742,
      date: "2025-01-07",
      meetingType: MeetingType.Regular,
      meetingName: "City Council - Successor Agency - Housing Authority on 2025-01-07 5:30 PM",
      jurisdiction: "fullerton",
      body: "council",
      jurisdictionLabel: "Fullerton",
      bodyLabel: "Council",
      meetingTypeLabel: "Regular meeting",
      agendaUrl: "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1989",
      videoUrl: "https://fullerton.granicus.com/player/clip/1989?view_id=2",
    });
  });

  it("answers null for a document bound to no meeting", () => {
    expect(encodeHomeMeeting(makeSearchHit())).toBe(null);
  });

  it("refuses a home among none of the match's links", () => {
    expect(() => encodeHomeMeeting({ ...MINUTES, homeMeetingId: 48740 })).toThrow(
      "match de12a4f1-0000-4000-8000-000000000001 has home meeting 48740 among none of its links",
    );
  });
});

describe("MEETING_TYPE_LABELS", () => {
  it("names every kind of sitting, each in its own words", () => {
    const labels = Object.values(MeetingType).map((type) => MEETING_TYPE_LABELS[type]);
    expect(labels).toStrictEqual([
      "Cancelled meeting",
      "Continued meeting",
      "Closed session",
      "Study session",
      "Adjourned meeting",
      "Special meeting",
      "Regular meeting",
    ]);
  });
});

describe("encodeMatchPlacement", () => {
  it("lists the items of the home meeting only, and the matching pages", () => {
    expect(encodeMatchPlacement(MINUTES)).toStrictEqual({ items: [], matchingPages: [2, 5], matchingPageCount: 2 });

    expect(encodeMatchPlacement({ ...MINUTES, homeMeetingId: 48741 }).items).toStrictEqual([
      { id: 79705, number: "1.", title: "JANUARY 7, 2025 MEETING MINUTES" },
    ]);
  });

  it("lists every item of the home meeting a document is filed under, in its links' order", () => {
    const second: MeetingLink = { ...JAN21, agendaItem: { id: 79710, number: "6.", title: "Consent calendar" } };
    const filedTwice = { ...MINUTES, meetingLinks: [JAN7, JAN21, second], homeMeetingId: 48741 };
    expect(encodeMatchPlacement(filedTwice).items.map((item) => item.id)).toStrictEqual([79705, 79710]);
  });
});

describe("encodePublicSearchResponse groups", () => {
  it("names each group's meeting once, its size, and the matches not shown", () => {
    const report = makeSearchHit({
      documentId: "de12a4f1-0000-4000-8000-000000000002",
      meetingLinks: [JAN7],
      homeMeetingId: 48742,
      groupMatchCount: 5,
    });
    const loose = makeSearchHit({ documentId: "de12a4f1-0000-4000-8000-000000000003" });
    const response = encodePublicSearchResponse(
      [{ ...MINUTES, groupMatchCount: 5 }, report, loose],
      { ...ANSWER, totalGroups: 2, totalMatches: 6, matchingDocuments: 6 },
      0, 20, [], [],
    );
    expect(response.groups.map((group) => [
      group.meeting?.meetingId ?? null, group.matchCount, group.moreMatches, group.matches.map((hit) => hit.documentId),
    ])).toStrictEqual([
      [48742, 5, 3, [MINUTES.documentId, report.documentId]],
      [null, 1, 0, [loose.documentId]],
    ]);
    expect([response.totalGroups, response.totalMatches]).toStrictEqual([2, 6]);
  });

  it("keeps a regular and a special meeting of one body on one day as two groups", () => {
    const special: MeetingLink = { ...JAN7, meetingId: 48743, meetingType: MeetingType.Special, meetingName: "Special Meeting" };
    const regularMatch = makeSearchHit({ documentId: "de12a4f1-0000-4000-8000-000000000004", meetingLinks: [JAN7], homeMeetingId: 48742 });
    const specialMatch = makeSearchHit({ documentId: "de12a4f1-0000-4000-8000-000000000005", meetingLinks: [special], homeMeetingId: 48743 });
    const response = encodePublicSearchResponse([regularMatch, specialMatch], ANSWER, 0, 20, [], []);
    expect(response.groups.map((group) => [group.meeting?.meetingId, group.meeting?.date, group.meeting?.meetingTypeLabel]))
      .toStrictEqual([[48742, "2025-01-07", "Regular meeting"], [48743, "2025-01-07", "Special meeting"]]);
  });
});

function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function generatedPage(next: () => number): readonly PublicSearchMatch[] {
  const matches: PublicSearchMatch[] = [];
  const groups = Math.floor(next() * 6);
  for (let group = 0; group < groups; group += 1) {
    const bound = next() < 0.7;
    const shown = bound ? 1 + Math.floor(next() * 3) : 1;
    const held = bound ? shown + Math.floor(next() * 4) : 1;
    const meetingId = 50000 + group;
    const link: MeetingLink = {
      ...JAN21,
      meetingId,
      meetingType: Object.values(MeetingType)[Math.floor(next() * 7)] ?? MeetingType.Regular,
      agendaItem: next() < 0.5 ? { id: meetingId * 10, number: next() < 0.5 ? null : "2.", title: "Item" } : null,
    };
    const homeLink: MeetingLink = link.agendaItem === null ? { ...link, role: JAN7.role } : link;
    for (let index = 0; index < shown; index += 1) {
      const pages = Array.from({ length: Math.floor(next() * 4) }, (_, page) => page + 1);
      matches.push(makeSearchHit({
        documentId: `00000000-0000-4000-8000-${String(group * 10 + index).padStart(12, "0")}`,
        meetingLinks: bound ? [homeLink, JAN7] : [],
        homeMeetingId: bound ? meetingId : null,
        groupMatchCount: held,
        matchingPages: pages,
        matchingPageCount: pages.length + Math.floor(next() * 3),
      }));
    }
  }
  return matches;
}

describe("encodePublicSearchResponse groups over generated pages", () => {
  it("builds one group per home meeting and per unbound document, each counting what it does not show (300 pages)", () => {
    const next = lcg(20261125);
    let groupsChecked = 0;
    let pagesWithGroups = 0;
    for (let pageIndex = 0; pageIndex < 300; pageIndex += 1) {
      const page = generatedPage(next);
      const response = encodePublicSearchResponse(page, ANSWER, 0, 20, [], []);
      const keys = new Set(page.map((match) => match.homeMeetingId ?? match.documentId));
      expect(response.groups).toHaveLength(keys.size);
      for (const group of response.groups) {
        expect(group.moreMatches).toBe(group.matchCount - group.matches.length);
        groupsChecked += 1;
      }
      pagesWithGroups += response.groups.length === 0 ? 0 : 1;
    }

    expect([groupsChecked > pagesWithGroups, pagesWithGroups > 200]).toStrictEqual([true, true]);
  });
});
