import { describe, expect, it } from "vitest";
import { MeetingType, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { MeetingPlatform } from "@councilalerts/shared";
import { checkRenamedInPlace } from "../../src/actions/ingest-meeting/index.js";
import type { ParsedMeeting } from "@councilalerts/civic-sources";

function makeMeeting(overrides: Partial<ParsedMeeting> = {}): ParsedMeeting {
  return {
    jurisdiction: "irvine",
    bodySlug: "council",
    platform: MeetingPlatform.Granicus,
    date: "2026-07-28",
    meetingType: MeetingType.Regular,
    startTime: null,
    location: null,
    name: "REVISED AGENDA - CITY COUNCIL REGULAR MEETING",
    agendaUrl: "https://example.com/agenda",
    agendaExtractUrl: null,
    minutesUrl: null,
    videoUrl: null,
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

describe("checkRenamedInPlace", (): void => {
  it("does not emit when renamedCount is zero", (): void => {
    const notifications: string[] = [];
    checkRenamedInPlace(0, [makeMeeting()], (m: string): void => {
      notifications.push(m);
    });
    expect(notifications).toHaveLength(0);
  });

  it("emits when a rename-in-place meeting was kept", (): void => {
    const notifications: string[] = [];
    checkRenamedInPlace(1, [makeMeeting()], (m: string): void => {
      notifications.push(m);
    });
    expect(notifications).toEqual([
      "[ingest_meeting] rename-in-place detected: 1 meeting(s) with a notice's name " +
        "and agenda items kept as real meetings this run (revision workflow — " +
        "Granicus-style 'REVISED AGENDA - ' prefix or equivalent). Body: council. " +
        "Reconcile will UPDATE agenda-item titles + record the new fingerprint in watcher_seen.",
    ]);
  });

  it("carries the count when several renames were kept in one run", (): void => {
    const notifications: string[] = [];
    checkRenamedInPlace(
      3,
      [makeMeeting({ bodySlug: "great-park" })],
      (m: string): void => {
        notifications.push(m);
      },
    );
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatch(/rename-in-place detected: 3/);
    expect(notifications[0]).toMatch(/Body: great-park/);
  });

  it(
    "emits the sentinel body hint when the meetings batch is empty (defensive branch)",
    (): void => {
      const notifications: string[] = [];
      checkRenamedInPlace(1, [], (m: string): void => {
        notifications.push(m);
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatch(/Body: <unknown>/);
    },
  );
});
