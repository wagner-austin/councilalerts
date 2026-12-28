import { describe, expect, it } from "vitest";
import { MeetingType } from "@councilalerts/civic-sources";
import type { LegistarEventItem } from "../../../../src/clients/legistar/types.js";
import type { SourceObservation } from "@councilalerts/civic-sources";
import { knownPlatformKeyMember, PlatformKeyType } from "@councilalerts/shared";

import {
  _setClientFactoryForTesting,
  parseLegistarStructural,
} from "../../../../src/parsers/meeting/legistar-structural/orchestrator.js";
import { buildParserContext } from "../../../_test-hooks.js";
import {
  SOURCE_CONFIG,
  attachment,
  event,
  installLegistarFixture,
  makeFakeClient,
  matter,
} from "./_harness.js";

installLegistarFixture();

const HORIZON = Object.freeze({ today: "2026-12-18", through: "2027-01-17" });

describe("parseLegistarStructural — scheduled placeholders up to 30 days out", () => {
  it("admits unpublished future events in [today, today+30] under scheduled:true and excludes hidden, cancelled, past, beyond-horizon, and duplicate-slot rows", async () => {
    const events = [

      event(1001, "2026-12-18", {
        eventTime: "5:30 PM",
        eventLocation: "Council Chamber",
        agendaFile: "https://orange.legistar1.com/1001.pdf",
        agendaStatusName: "Final",
      }),

      event(1002, "2026-12-22", {
        eventTime: null,
        eventLocation: null,
        agendaFile: "https://orange.legistar1.com/1002.pdf",
        agendaStatusName: "Final",
      }),

      event(1852, "2026-12-22", {
        eventTime: null,
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
      }),

      event(1842, "2027-01-12", {
        eventTime: "6:00 PM",
        eventLocation: "City Council Chamber",
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Closed",
        comment: null,
      }),

      event(1843, "2027-01-17", {
        eventTime: "4:00 PM",
        eventLocation: "Civic Center",
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
        comment: "SPECIAL MEETING",
      }),

      event(1844, "2027-01-05", {
        eventTime: null,
        eventLocation: null,
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: null,
      }),

      event(1845, "2027-01-06", {
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Hidden",
      }),

      event(1846, "2027-01-07", {
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
        comment: "MEETING CANCELED",
      }),

      event(1847, "2026-12-17", {
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
      }),

      event(1848, "2027-01-18", {
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
      }),

      event(1849, "2026-12-18", {
        eventTime: "5:30 PM",
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
      }),

      event(1850, "2027-01-08", {
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
        media: "999",
      }),

      event(1851, "2027-01-09", {
        agendaFile: null,
        agendaLastPublishedUtc: null,
        agendaStatusName: "Scheduled",
        minutesFile: "https://orange.legistar1.com/1851-m.pdf",
      }),
    ];

    _setClientFactoryForTesting(() =>
      makeFakeClient({
        events,
        matters: [],
        attachmentsByMatterId: new Map(),
        itemsByEventId: new Map([[1001, []], [1002, []]]),
      }),
    );

    let observed: SourceObservation | undefined;
    const listedKeys: string[] = [];
    const meetings = await parseLegistarStructural(
      SOURCE_CONFIG,
      buildParserContext({
        scheduledHorizon: HORIZON,
        getKnownPlatformKeys: async (_j, _b, obs) => {
          observed = obs;
          return new Set();
        },
        reportObservedListingKeys: (keys) => {
          listedKeys.push(...keys);
        },
      }),
    );

    expect(observed?.count).toBe(2);
    expect(observed?.newestMeetingDate).toBe("2026-12-22");

    expect(listedKeys).toContain(knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "1842"));
    expect(listedKeys).toContain(knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "1001"));

    const published = meetings.filter((m) => !m.scheduled);
    const scheduled = meetings.filter((m) => m.scheduled);
    expect(published.map((m) => m.platformKeys[0]?.keyValue)).toStrictEqual(["1001", "1002"]);
    expect(scheduled.map((m) => ({
      key: m.platformKeys[0]?.keyValue,
      date: m.date,
      startTime: m.startTime,
      location: m.location,
      meetingType: m.meetingType,
      agendaUrl: m.agendaUrl,
      agendaExtractUrl: m.agendaExtractUrl,
      minutesUrl: m.minutesUrl,
      videoUrl: m.videoUrl,
      items: m.agendaItems.length,
    }))).toStrictEqual([
      {
        key: "1842",
        date: "2027-01-12",
        startTime: "18:00",
        location: "City Council Chamber",
        meetingType: MeetingType.Regular,
        agendaUrl: null,
        agendaExtractUrl: null,
        minutesUrl: null,
        videoUrl: null,
        items: 0,
      },
      {
        key: "1843",
        date: "2027-01-17",
        startTime: "16:00",
        location: "Civic Center",
        meetingType: MeetingType.Special,
        agendaUrl: null,
        agendaExtractUrl: null,
        minutesUrl: null,
        videoUrl: null,
        items: 0,
      },
      {
        key: "1844",
        date: "2027-01-05",
        startTime: null,
        location: null,
        meetingType: MeetingType.Regular,
        agendaUrl: null,
        agendaExtractUrl: null,
        minutesUrl: null,
        videoUrl: null,
        items: 0,
      },
    ]);
  });

  it("admits zero scheduled placeholders when scheduledHorizon is null and skips reporting listing keys on empty listing", async () => {
    _setClientFactoryForTesting(() =>
      makeFakeClient({ events: [], matters: [], attachmentsByMatterId: new Map(), itemsByEventId: new Map() }),
    );
    let reported = false;
    const empty = await parseLegistarStructural(
      SOURCE_CONFIG,
      buildParserContext({
        scheduledHorizon: null,
        reportObservedListingKeys: () => {
          reported = true;
        },
      }),
    );
    expect(empty).toStrictEqual([]);
    expect(reported).toBe(false);
  });

  it("skips getMattersOfBodies and minutes-by-date joins when minutesMatterTitlePattern is omitted (schedule tier)", async () => {

    const events = [
      event(2001, "2026-12-21", {
        eventTime: "7:00 PM",
        eventLocation: "Council Chambers",
        agendaFile: "https://pomona.legistar1.com/2001_Agenda.pdf",
        minutesFile: null,
        agendaStatusName: "Final",
      }),
    ];
    const matters = [matter(9001, "MINUTES", "2027-01-04")];
    const attachmentsByMatterId = new Map([
      [
        9001,
        [
          attachment(
            501,
            "12-21-2026 Regular Meeting Minutes.pdf",
            "https://pomona.legistar1.com/501_Minutes.pdf",
          ),
        ],
      ],
    ]);

    const scheduleClient = makeFakeClient({
      events,
      matters,
      attachmentsByMatterId,
      itemsByEventId: new Map([[2001, []]]),
    });
    _setClientFactoryForTesting(() => scheduleClient);

    const scheduleConfig = Object.freeze({
      legistarClient: "pomona",
      legistarBodyIds: [138],
      jurisdiction: "pomona",
      bodySlug: "council",
    });
    const scheduleMeetings = await parseLegistarStructural(
      scheduleConfig,
      buildParserContext({ scheduledHorizon: HORIZON }),
    );
    expect(scheduleClient._calls.matters).toBe(0);
    expect(scheduleClient._calls.attachmentsByMatterId.size).toBe(0);
    expect(scheduleMeetings).toHaveLength(1);
    expect(scheduleMeetings[0]?.minutesUrl).toBeNull();

    const fullClient = makeFakeClient({
      events,
      matters,
      attachmentsByMatterId,
      itemsByEventId: new Map([[2001, []]]),
    });
    _setClientFactoryForTesting(() => fullClient);

    const fullMeetings = await parseLegistarStructural(
      { ...scheduleConfig, minutesMatterTitlePattern: "^ *MINUTES *$" },
      buildParserContext({ scheduledHorizon: HORIZON }),
    );
    expect(fullClient._calls.matters).toBe(1);
    expect(fullClient._calls.attachmentsByMatterId.get(9001)).toBe(1);
    expect(fullMeetings).toHaveLength(1);
    expect(fullMeetings[0]?.minutesUrl).toBe(
      "https://pomona.legistar1.com/501_Minutes.pdf",
    );
  });

  it("at ingestionTier=schedule skips EventItems, MatterAttachments, matters and resolveEventDocuments while emitting scheduledLinks (broken-invariant twin)", async () => {
    const pastEvent = event(3000, "2026-12-01", {
      agendaFile: "https://mwdh2o.legistar1.com/3000_Agenda.pdf",
    });
    const publishedEvent = event(3001, "2027-01-12", {
      eventTime: "12:30 PM",
      eventLocation: "Boardroom",
      agendaFile: "https://mwdh2o.legistar1.com/3001_Agenda.pdf",
      inSiteUrl: "https://mwdh2o.legistar.com/MeetingDetail.aspx?LEGID=3001",
      media: "12208",
      minutesFile: null,
      agendaStatusName: "Final",
    });
    const inSitePublishedEvent = event(3002, "2027-01-13", {
      eventTime: "10:00 AM",
      eventLocation: "Board Room",
      agendaFile: null,
      agendaLastPublishedUtc: "2027-01-10T00:00:00",
      inSiteUrl: "https://lausd.legistar.com/MeetingDetail.aspx?LEGID=3002",
      media: null,
      agendaStatusName: "Final",
    });
    const unpublishedFuture = event(3003, "2027-01-14", {
      eventTime: "9:30 AM",
      eventLocation: "Chambers",
      agendaFile: null,
      agendaLastPublishedUtc: null,
      inSiteUrl: "https://octa.legistar.com/MeetingDetail.aspx?LEGID=3003",
      media: null,
      agendaStatusName: null,
    });
    const hiddenFuture = event(3004, "2027-01-15", {
      agendaFile: null,
      agendaStatusName: "Hidden",
    });
    const cancelledFuture = event(3005, "2027-01-15", {
      agendaFile: "https://mwdh2o.legistar1.com/3005_Agenda.pdf",
      comment: "MEETING CANCELED",
    });
    const testRow = event(3006, "2027-01-15", {
      comment: "TEST TEST TEST",
    });
    const beyondHorizon = event(3007, "2027-02-20", {
      agendaFile: "https://mwdh2o.legistar1.com/3007_Agenda.pdf",
    });

    const sampleItem: LegistarEventItem = Object.freeze({
      eventItemId: 8001,
      eventId: 3001,
      agendaSequence: 1,
      agendaNumber: "1",
      title: "Approve Water Contract",
      actionName: "Approve",
      matterId: 9100,
      matterType: "Board Letter",
      matterFile: "2027-01",
      matterName: "Water Contract",
      agendaNote: null,
      minutesNote: null,
      minutesSequence: null,
      passed: null,
      video: null,
    });
    const matters = [matter(9200, "MINUTES", "2027-01-14")];
    const attachmentsByMatterId = new Map([
      [9100, [attachment(601, "Staff Report.pdf", "https://mwdh2o.legistar1.com/601_Report.pdf")]],
      [9200, [attachment(602, "01-12-2027 Minutes.pdf", "https://mwdh2o.legistar1.com/602_Minutes.pdf")]],
    ]);

    const scheduleClient = makeFakeClient({
      events: [
        pastEvent,
        publishedEvent,
        inSitePublishedEvent,
        unpublishedFuture,
        hiddenFuture,
        cancelledFuture,
        testRow,
        beyondHorizon,
      ],
      matters,
      itemsByEventId: new Map([[3001, [sampleItem]]]),
      attachmentsByMatterId,
    });
    _setClientFactoryForTesting(() => scheduleClient);

    const scheduleConfig = Object.freeze({
      legistarClient: "mwdh2o",
      legistarBodyIds: [138],
      jurisdiction: "mwd",
      bodySlug: "board",
    });

    let observedKeys: ReadonlySet<string> | null = null;
    const scheduleMeetings = await parseLegistarStructural(
      scheduleConfig,
      buildParserContext({
        ingestionTier: "schedule",
        scheduledHorizon: HORIZON,
        reportObservedListingKeys: (keys) => {
          observedKeys = keys;
        },
      }),
    );

    expect(scheduleClient._calls.itemsByEventId.size).toBe(0);
    expect(scheduleClient._calls.resolveByEventId.size).toBe(0);
    expect(scheduleClient._calls.matters).toBe(0);
    expect(scheduleClient._calls.attachmentsByMatterId.size).toBe(0);

    expect(observedKeys).toEqual(
      new Set([
        knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "3000"),
        knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "3001"),
        knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "3002"),
        knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "3003"),
        knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "3004"),
        knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "3005"),
        knownPlatformKeyMember(PlatformKeyType.LegistarEventId, "3007"),
      ]),
    );
    expect(
      scheduleMeetings.map((m) => ({
        id: m.platformKeys[0]?.keyValue,
        date: m.date,
        startTime: m.startTime,
        location: m.location,
        scheduled: m.scheduled,
        scheduledLinks: m.scheduledLinks,
        items: m.agendaItems.length,
      })),
    ).toEqual([
      {
        id: "3001",
        date: "2027-01-12",
        startTime: "12:30",
        location: "Boardroom",
        scheduled: true,
        scheduledLinks: {
          agendaUrl: "https://mwdh2o.legistar1.com/3001_Agenda.pdf",
          videoUrl: "https://mwdh2o.legistar.com/Video.aspx?Mode=Granicus&ID1=12208&Mode2=Video",
        },
        items: 0,
      },
      {
        id: "3002",
        date: "2027-01-13",
        startTime: "10:00",
        location: "Board Room",
        scheduled: true,
        scheduledLinks: {
          agendaUrl: "https://lausd.legistar.com/MeetingDetail.aspx?LEGID=3002",
          videoUrl: null,
        },
        items: 0,
      },
      {
        id: "3003",
        date: "2027-01-14",
        startTime: "09:30",
        location: "Chambers",
        scheduled: true,
        scheduledLinks: null,
        items: 0,
      },
    ]);

    const fullClient = makeFakeClient({
      events: [publishedEvent],
      matters,
      itemsByEventId: new Map([[3001, [sampleItem]]]),
      attachmentsByMatterId,
    });
    _setClientFactoryForTesting(() => fullClient);

    const fullMeetings = await parseLegistarStructural(
      { ...scheduleConfig, minutesMatterTitlePattern: "^ *MINUTES *$" },
      buildParserContext({ ingestionTier: "full", scheduledHorizon: HORIZON }),
    );
    expect(fullClient._calls.itemsByEventId.get(3001)).toBe(1);
    expect(fullClient._calls.resolveByEventId.get(3001)).toBe(1);
    expect(fullClient._calls.matters).toBe(1);
    expect(fullClient._calls.attachmentsByMatterId.get(9100)).toBe(1);
    expect(fullClient._calls.attachmentsByMatterId.get(9200)).toBe(1);
    expect(fullMeetings).toHaveLength(1);
    expect(fullMeetings[0]?.agendaItems).toHaveLength(1);
    expect(fullMeetings[0]?.agendaItems[0]?.title).toBe("Approve Water Contract");

    const emptyClient = makeFakeClient({
      events: [],
      matters: [],
      attachmentsByMatterId: new Map(),
    });
    _setClientFactoryForTesting(() => emptyClient);
    let emptyObservedCalls = 0;
    const emptyResult = await parseLegistarStructural(
      scheduleConfig,
      buildParserContext({
        ingestionTier: "schedule",
        scheduledHorizon: null,
        reportObservedListingKeys: () => {
          emptyObservedCalls += 1;
        },
      }),
    );
    expect(emptyObservedCalls).toBe(0);
    expect(emptyResult).toEqual([]);
  });
});
