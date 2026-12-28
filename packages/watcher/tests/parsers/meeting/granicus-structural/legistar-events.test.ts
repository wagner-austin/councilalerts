import { describe, expect, it } from "vitest";
import { UnfiledReason, encodeUnfiledListing } from "@councilalerts/civic-sources";
import {
  buildEventsUrl as buildLegistarEventsUrl,
} from "../../../../src/clients/legistar/api-urls.js";
import type { ParsedMeeting, SourceObservation } from "@councilalerts/civic-sources";
import { PlatformKeyType, createRealHttpClient, type StubResponse } from "@councilalerts/shared";

import { parseGranicusStructural } from "../../../../src/parsers/meeting/granicus-structural/index.js";
import { buildParserContext } from "../../../_test-hooks.js";
import { ITEM_NO_ACTION_HTML } from "../../../clients/granicus/structural/_harness.js";
import {
  installGranicusStubFixture,
  okHtml,
  rewriteGranicusToStub,
  rewriteLegistarApiToStub,
  stub,
  toPath,
} from "./_harness.js";

installGranicusStubFixture();

const VIEW = "https://fullerton.granicus.com/ViewPublisher.php?view_id=2";
const FULLERTON = { granicusSubdomain: "fullerton", viewId: 2, jurisdiction: "fullerton", bodySlug: "council" };
const LEGISTAR = { legistarClient: "fullerton", legistarBodyIds: [138] };

function row(date: string, clipId: string, duration: string): string {
  return `<tr><td headers="Name">City Council Meeting</td><td>${date}</td>
    <td headers="Duration">${duration}</td>
    <td><a href="/AgendaViewer.php?view_id=2&clip_id=${clipId}&event_id=evt-${clipId}">Agenda</a></td></tr>`;
}

function agendaOf(clipId: string): string {
  return toPath(`https://fullerton.granicus.com/GeneratedAgendaViewer.php?view_id=2&event_id=evt-${clipId}`);
}

function event(eventId: number, date: string, media: string | null, comment: string | null = null): Record<string, unknown> {
  return {
    EventId: eventId,
    EventBodyId: 138,
    EventBodyName: "City Council",
    EventDate: `${date}T00:00:00`,
    EventTime: "5:30 PM",
    EventLocation: "Council Chambers",
    EventAgendaFile: null,
    EventMinutesFile: null,
    EventMedia: media,
    EventInSiteURL: `https://fullerton.legistar.com/MeetingDetail.aspx?LEGID=${String(eventId)}`,
    EventComment: comment,
    EventAgendaStatusName: "Final",
    EventAgendaLastPublishedUTC: null,
  };
}

async function parse(
  legistar: Record<string, unknown>,
  events: readonly Record<string, unknown>[] = [
    event(2352, "2024-01-09", null),
    event(2004, "2022-09-20", "1538"),
    event(2003, "2022-09-20", null, "Test of the publishing system"),
  ],
): Promise<{ readonly meetings: readonly ParsedMeeting[]; readonly observed: readonly SourceObservation[] }> {
  stub.setResponsesByPath(
    new Map<string, StubResponse>([
      [
        toPath(VIEW),
        okHtml(
          `<html><body><table>
            ${row("September 20, 2022", "1537", "00h 00m")}
            ${row("September 20, 2022", "1538", "04h 10m")}
            ${row("January 9, 2024", "1700", "01h 05m")}
            ${row("January 9, 2024", "1701", "02h 40m")}
            ${row("June 4, 2019", "900", "03h 00m")}
          </table></body></html>`,
        ),
      ],
      [
        toPath(buildLegistarEventsUrl("fullerton", [138], 0)),
        {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(events),
        },
      ],
      ...["1537", "1538", "1700", "1701", "900"].map((clipId): [string, StubResponse] => [agendaOf(clipId), okHtml(ITEM_NO_ACTION_HTML)]),
    ]),
  );
  return parseServed(legistar);
}

async function parseServed(
  legistar: Record<string, unknown>,
): Promise<{ readonly meetings: readonly ParsedMeeting[]; readonly observed: readonly SourceObservation[] }> {
  const observed: SourceObservation[] = [];
  const ctx = buildParserContext({
    httpClient: createRealHttpClient({ middleware: [rewriteGranicusToStub(stub.url), rewriteLegistarApiToStub(stub.url)] }),
    getKnownPlatformKeys: async (_j: string, _b: string, observation: SourceObservation) => {
      observed.push(observation);
      return new Set<string>();
    },
  });
  const meetings = await parseGranicusStructural({ ...FULLERTON, ...legistar }, ctx);
  return { meetings, observed };
}

function redirect(location: string): StubResponse {
  return { status: 302, body: "", contentType: "text/html", headers: { location } };
}

describe("parseGranicusStructural with legistarRecordings", () => {
  it("files 2022-09-20's recording as the event naming it, keeps the clip of a day Legistar lists nothing on, and reports the rest by name", async () => {
    const { meetings, observed } = await parse(LEGISTAR);
    expect(meetings.map((m) => [m.date, m.platformKeys])).toEqual([
      [
        "2022-09-20",
        [
          { keyType: PlatformKeyType.GranicusEventId, keyValue: "evt-1538" },
          { keyType: PlatformKeyType.GranicusClipId, keyValue: "1538" },
          { keyType: PlatformKeyType.LegistarEventId, keyValue: "2004" },
        ],
      ],
      [
        "2019-06-04",
        [
          { keyType: PlatformKeyType.GranicusEventId, keyValue: "evt-900" },
          { keyType: PlatformKeyType.GranicusClipId, keyValue: "900" },
        ],
      ],
    ]);
    const clip = (id: string): readonly { readonly keyType: PlatformKeyType; readonly keyValue: string }[] => [
      { keyType: PlatformKeyType.GranicusEventId, keyValue: `evt-${id}` },
      { keyType: PlatformKeyType.GranicusClipId, keyValue: id },
    ];
    const unrecorded = [{ keyType: PlatformKeyType.LegistarEventId, keyValue: "2352" }];

    expect(observed).toEqual([
      {
        count: 2,
        candidateCount: 2,
        newestMeetingDate: "2022-09-20",
        sinceFloorCount: 1,

        recordingsSinceFloor: [{ member: "granicus_clip_id:1538", recording: "https://fullerton.granicus.com/player/clip/1538?view_id=2" }],
        unfiled: [
          { date: "2022-09-20", name: "City Council Meeting", recording: "https://fullerton.granicus.com/player/clip/1537?view_id=2", keys: clip("1537"), unrecordedMeetings: [], reason: UnfiledReason.NoEventRecordsIt },
          { date: "2024-01-09", name: "City Council Meeting", recording: "https://fullerton.granicus.com/player/clip/1700?view_id=2", keys: clip("1700"), unrecordedMeetings: unrecorded, reason: UnfiledReason.NoEventRecordsIt },
          { date: "2024-01-09", name: "City Council Meeting", recording: "https://fullerton.granicus.com/player/clip/1701?view_id=2", keys: clip("1701"), unrecordedMeetings: unrecorded, reason: UnfiledReason.NoEventRecordsIt },
        ],
      },
    ]);
    expect(stub.recorded.map((request) => request.path)).not.toContain(agendaOf("1537"));
  });

  it("unfiles a clip of its own whose agenda the council's Legistar training site published, and keeps one whose agenda is its event page", async () => {

    const trainingPdf =
      "https://san-clemente-training.legistar1.com/san-clemente/meetings/2024/2/1001_A_City_Council_24-02-15_Regular_Meeting_Agenda.pdf";
    const viewer = `/gview?url=${encodeURIComponent(trainingPdf)}&embedded=true`;
    stub.setResponsesByPath(
      new Map<string, StubResponse>([
        [
          toPath(VIEW),
          okHtml(
            `<html><body><table>
              ${row("September 20, 2022", "1538", "04h 10m")}
              <tr><td headers="Name">City Council Meeting</td><td>May 2, 2023</td>
                <td headers="Duration">00h 03m</td>
                <td><a href="/AgendaViewer.php?view_id=2&clip_id=1650">Agenda</a></td></tr>
              ${row("June 6, 2023", "1660", "02h 00m")}
            </table></body></html>`,
          ),
        ],
        [
          toPath(buildLegistarEventsUrl("fullerton", [138], 0)),
          { status: 200, contentType: "application/json", body: JSON.stringify([event(2004, "2022-09-20", "1538")]) },
        ],
        ["/AgendaViewer.php?view_id=2&clip_id=1650", redirect(viewer)],
        [viewer, okHtml("<html><body>viewer</body></html>")],
        ["/AgendaViewer.php?view_id=2&clip_id=1660&event_id=evt-1660", redirect(agendaOf("1660"))],
        ...["1538", "1660"].map((clipId): [string, StubResponse] => [agendaOf(clipId), okHtml(ITEM_NO_ACTION_HTML)]),
      ]),
    );
    const { meetings, observed } = await parseServed(LEGISTAR);
    expect(meetings.map((m) => [m.date, m.platformKeys.map((key) => key.keyValue).join(" ")])).toEqual([
      ["2022-09-20", "evt-1538 1538 2004"],
      ["2023-06-06", "evt-1660 1660"],
    ]);
    expect(observed.map((observation) => [observation.count, observation.unfiled])).toEqual([
      [
        2,
        [
          {
            date: "2023-05-02",
            name: "City Council Meeting",
            recording: "https://fullerton.granicus.com/player/clip/1650?view_id=2",
            keys: [{ keyType: PlatformKeyType.GranicusClipId, keyValue: "1650" }],
            unrecordedMeetings: [],
            reason: UnfiledReason.LegistarTraining,
          },
        ],
      ],
    ]);

    const paths = stub.recorded.map((request) => request.path);
    expect(paths.filter((path) => path === viewer)).toHaveLength(1);
    expect(paths).not.toContain("/AgendaViewer.php?view_id=2&clip_id=1538&event_id=evt-1538");
  });

  it("reports one clip under each rule's name, as the run's unfiled listings record it", async () => {

    const trainingPdf = "https://san-clemente-training.legistar1.com/san-clemente/meetings/2024/2/1001_A.pdf";
    const viewer = `/gview?url=${encodeURIComponent(trainingPdf)}`;
    const agenda = (clipId: string): string => `<a href="/AgendaViewer.php?view_id=2&clip_id=${clipId}&event_id=evt-${clipId}">Agenda</a>`;
    stub.setResponsesByPath(
      new Map<string, StubResponse>([
        [
          toPath(VIEW),
          okHtml(
            `<html><body><table>
              ${row("September 20, 2022", "1537", "00h 00m")}
              ${row("September 20, 2022", "1538", "04h 10m")}
              ${row("January 9, 2024", "1700", "01h 05m")}
              <tr><td headers="Name">City Council Meeting - TEST MEETING</td><td>March 7, 2023</td>
                <td headers="Duration">00h 20m</td><td>${agenda("1750")}</td></tr>
              <tr><td headers="Name">City Council on 2024-05-01 4:30 PM</td><td headers="Date">Apr 8, 2024</td>
                <td headers="Duration">00h 43m</td><td>${agenda("123")}</td></tr>
              <tr><td headers="Name">City Council Meeting</td><td>June 6, 2023</td>
                <td headers="Duration">00h 00m</td><td><a href="/MediaPlayer.php?view_id=2&clip_id=1809">Video</a></td></tr>
              ${row("June 6, 2023", "1810", "02h 00m")}
              <tr><td headers="Name">City Council Meeting</td><td>May 2, 2023</td>
                <td headers="Duration">00h 03m</td><td><a href="/AgendaViewer.php?view_id=2&clip_id=1650">Agenda</a></td></tr>
            </table></body></html>`,
          ),
        ],
        [
          toPath(buildLegistarEventsUrl("fullerton", [138], 0)),
          {
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([event(2004, "2022-09-20", "1538"), event(2352, "2024-01-09", "1700"), event(2353, "2024-01-09", "1700")]),
          },
        ],
        ["/AgendaViewer.php?view_id=2&clip_id=1650", redirect(viewer)],
        [viewer, okHtml("<html><body>viewer</body></html>")],
        ["/AgendaViewer.php?view_id=2&clip_id=1810&event_id=evt-1810", redirect(agendaOf("1810"))],
        ...["1538", "1810"].map((clipId): [string, StubResponse] => [agendaOf(clipId), okHtml(ITEM_NO_ACTION_HTML)]),
      ]),
    );
    const { meetings, observed } = await parseServed(LEGISTAR);
    expect(meetings.map((m) => m.platformKeys.map((key) => key.keyValue).join(" "))).toEqual(["evt-1538 1538 2004", "evt-1810 1810"]);
    expect(observed.flatMap((observation) => observation.unfiled.map((listing) => [listing.keys.map((key) => key.keyValue).join(" "), listing.reason]))).toEqual([
      ["evt-1537 1537", UnfiledReason.NoEventRecordsIt],
      ["evt-1700 1700", UnfiledReason.SeveralEventsNameIt],
      ["evt-1750 1750", UnfiledReason.TestMeeting],
      ["evt-123 123", UnfiledReason.PostedBeforeItsDay],
      ["1809", UnfiledReason.EmptyStart],
      ["1650", UnfiledReason.LegistarTraining],
    ]);

    expect(observed.flatMap((observation) => observation.unfiled.map((listing) => encodeUnfiledListing(listing).reason))).toEqual([
      "no_event_records_it",
      "several_events_name_it",
      "test_meeting",
      "posted_before_its_day",
      "empty_start",
      "legistar_training",
    ]);
  });

  it("files a clip an event names though its name fails the body's title filter, and still leaves out the other bodies' rows", async () => {

    const council = "City Council - Successor Agency - Housing Authority on 2023-11-21 5:30 PM";
    stub.setResponsesByPath(
      new Map<string, StubResponse>([
        [
          toPath(VIEW),
          okHtml(
            `<html><body><table>
              <tr><td headers="Name">112123 cc</td><td headers="Date">11/22/23</td>
                <td headers="Duration">00h 00m</td><td><a href="/MediaPlayer.php?view_id=2&clip_id=1813">Video</a></td></tr>
              <tr><td headers="Name">${council}</td><td headers="Date">11/21/23</td>
                <td headers="Duration">03h 48m</td><td><a href="/AgendaViewer.php?view_id=2&clip_id=1818">Agenda</a></td></tr>
              <tr><td headers="Name">Planning Commission on 2023-11-08</td><td headers="Date">11/08/23</td>
                <td headers="Duration">01h 30m</td><td><a href="/AgendaViewer.php?view_id=2&clip_id=1811">Agenda</a></td></tr>
              <tr><td headers="Name">Planning Commission on 2023-12-13</td><td headers="Date">12/13/23</td>
                <td headers="Duration"></td><td><a href="/AgendaViewer.php?view_id=2&event_id=evt-pc">Agenda</a></td></tr>
            </table></body></html>`,
          ),
        ],
        [
          toPath(buildLegistarEventsUrl("fullerton", [138], 0)),
          { status: 200, contentType: "application/json", body: JSON.stringify([event(2198, "2023-11-21", "1813")]) },
        ],
      ]),
    );
    const { meetings, observed } = await parseServed({ ...LEGISTAR, titlePattern: "city council" });
    expect(meetings.map((m) => [m.date, m.name, m.platformKeys.map((key) => key.keyValue).join(" ")])).toEqual([
      ["2023-11-22", "112123 cc", "1813 2198"],
    ]);
    expect(observed.flatMap((observation) => observation.unfiled.map((listing) => [listing.date, listing.name, listing.reason]))).toEqual([
      ["2023-11-21", council, UnfiledReason.NoEventRecordsIt],
    ]);

    expect(stub.recorded.map((request) => request.path).filter((path) => path.includes("clip_id=1811") || path.includes("evt-pc"))).toEqual([]);
  });

  it("drops a row the title filter fails when no event names its clip, as for a view no Legistar records", async () => {
    stub.setResponsesByPath(
      new Map<string, StubResponse>([
        [
          toPath(VIEW),
          okHtml(
            `<html><body><table>
              <tr><td headers="Name">112123 cc</td><td headers="Date">11/22/23</td>
                <td headers="Duration">00h 00m</td><td><a href="/MediaPlayer.php?view_id=2&clip_id=1813">Video</a></td></tr>
            </table></body></html>`,
          ),
        ],
        [
          toPath(buildLegistarEventsUrl("fullerton", [138], 0)),
          { status: 200, contentType: "application/json", body: JSON.stringify([event(2198, "2023-11-21", "1818")]) },
        ],
      ]),
    );
    const named = await parseServed({ ...LEGISTAR, titlePattern: "city council" });
    const unlinked = await parseServed({ titlePattern: "city council" });
    expect([named, unlinked].map(({ meetings, observed }) => [meetings.length, observed.map((o) => [o.count, o.unfiled])])).toEqual([
      [0, [[0, []]]],
      [0, [[0, []]]],
    ]);
  });

  it("reads no agenda landing for a council whose Legistar lists no event, every clip a meeting of its own", async () => {
    const { meetings, observed } = await parse(LEGISTAR, []);
    expect(meetings.map((m) => m.platformKeys.map((key) => key.keyValue).join(" "))).toEqual([
      "evt-1537 1537",
      "evt-1538 1538",
      "evt-1700 1700",
      "evt-1701 1701",
      "evt-900 900",
    ]);
    expect(observed.map((observation) => observation.unfiled)).toEqual([[]]);

    const paths = stub.recorded.map((request) => request.path);
    expect(paths.filter((path) => path.includes("clip_id=900"))).toEqual([]);
    expect(paths).toContain("/AgendaViewer.php?view_id=2&clip_id=1537&event_id=evt-1537");
  });

  it("files every clip as the meeting of its date, reading no Legistar events, when the source names none", async () => {
    const { meetings, observed } = await parse({});
    expect(meetings.map((m) => m.platformKeys.map((key) => key.keyValue).join(" "))).toEqual([
      "evt-1537 1537",
      "evt-1538 1538",
      "evt-1700 1700",
      "evt-1701 1701",
      "evt-900 900",
    ]);
    expect(observed.map((observation) => [observation.count, observation.unfiled])).toEqual([[5, []]]);
    expect(stub.recorded.map((request) => request.path)).not.toContain(toPath(buildLegistarEventsUrl("fullerton", [138], 0)));
  });
});
