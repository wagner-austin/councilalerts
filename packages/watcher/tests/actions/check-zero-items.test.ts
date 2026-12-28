import { describe, expect, it } from "vitest";
import { MeetingType, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { MeetingPlatform } from "@councilalerts/shared";
import { checkZeroItemsAfterIngest } from "../../src/actions/ingest-meeting/index.js";
import type { ParsedMeeting } from "@councilalerts/civic-sources";

function makeMeeting(overrides: Partial<ParsedMeeting> = {}): ParsedMeeting {
  return {
    jurisdiction: "irvine",
    bodySlug: "finance-commission",
    platform: MeetingPlatform.Granicus,
    date: "2026-06-01",
    meetingType: MeetingType.Regular,
    startTime: null,
    location: null,
    name: "FINANCE COMMISSION REGULAR MEETING",
    agendaUrl: "https://example.com/agenda",
    agendaExtractUrl: null,
    minutesUrl: null,
    videoUrl: "https://example.com/video.mp4",
    platformKeys: [],
    agendaItems: [],
    minutesText: null,
    unplacedDocuments: null,
    unservedDocuments: [],
    itemsDeferTo: null,
    distinctFrom: [],
    contentDigest: "abc",
    videoPassword: "",
    documentAccess: OPEN_DOWNLOAD_ACCESS,
    scheduled: false,
    scheduledLinks: null,
    ...overrides,
  };
}

describe("checkZeroItemsAfterIngest", () => {
  it("does not warn when items were inserted", (): void => {
    const warnings: string[] = [];
    checkZeroItemsAfterIngest([makeMeeting()], 5, (m: string): void => { warnings.push(m); });
    expect(warnings).toHaveLength(0);
  });

  it("warns when non-canceled meetings with video have 0 items", (): void => {
    const warnings: string[] = [];
    checkZeroItemsAfterIngest([makeMeeting()], 0, (m: string): void => { warnings.push(m); });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/0 agenda items ingested/);
    expect(warnings[0]).toMatch(/finance-commission/);
  });

  it("does not warn when all meetings are canceled", (): void => {
    const warnings: string[] = [];
    checkZeroItemsAfterIngest(
      [makeMeeting({ name: "FINANCE COMMISSION - CANCELED" })],
      0,
      (m: string): void => { warnings.push(m); },
    );
    expect(warnings).toHaveLength(0);
  });

  it("does not warn when all meetings are PDF-only", (): void => {
    const warnings: string[] = [];
    checkZeroItemsAfterIngest(
      [makeMeeting({ agendaExtractUrl: "https://example.com/agenda.pdf" })],
      0,
      (m: string): void => { warnings.push(m); },
    );
    expect(warnings).toHaveLength(0);
  });

  it("does not warn when non-canceled meetings have no video", (): void => {
    const warnings: string[] = [];
    checkZeroItemsAfterIngest(
      [makeMeeting({ videoUrl: null })],
      0,
      (m: string): void => { warnings.push(m); },
    );
    expect(warnings).toHaveLength(0);
  });

  it("does not warn on empty meetings array", (): void => {
    const warnings: string[] = [];
    checkZeroItemsAfterIngest([], 0, (m: string): void => { warnings.push(m); });
    expect(warnings).toHaveLength(0);
  });
});
