import { describe, expect, it } from "vitest";
import { MeetingType } from "@councilalerts/civic-sources";
import type { MeetingListEntry } from "../../../../src/clients/granicus/meeting-list-walker.js";
import type { SourceObservation } from "@councilalerts/civic-sources";
import {
  PlatformKeyType,
  createRealHttpClient,
  knownPlatformKeyMember,
  type StubResponse,
} from "@councilalerts/shared";
import { parseGranicusStructural } from "../../../../src/parsers/meeting/granicus-structural/index.js";
import { withoutRelistedClips } from "../../../../src/parsers/meeting/granicus-structural/relisted-clips.js";
import { buildParserContext } from "../../../_test-hooks.js";
import { installGranicusStubFixture, okHtml, rewriteGranicusToStub, stub, toPath } from "./_harness.js";

installGranicusStubFixture();

const IFFA = "IRVINE FACILITIES FINANCING AUTHORITY REGULAR MEETING";
const IFFA_EVENT = "292bf11b-bee2-4c73-99fc-610e8c9855ff";
const EVENT_PAGE = `https://irvine.granicus.com/GeneratedAgendaViewer.php?event_id=${IFFA_EVENT}`;
const WORKSHOP = "City Council - Strategic Planning Workshop";
const WORKSHOP_PDF = "https://lagunabeachcity.granicus.com/DocumentViewer.php?file=lagunabeachcity_e07a5cc1.pdf&view=1";

function agendaOf(clipId: string): string {
  return `https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=${clipId}`;
}

function row(date: string, name: string, clipId: string | null, recordingMinutes: number | null = 60): MeetingListEntry {
  return {
    date,
    startTime: null,
    meetingType: MeetingType.Regular,
    name,
    agendaUrl: clipId === null ? null : agendaOf(clipId),
    minutesUrl: null,
    videoUrl: null,
    eventId: null,
    clipId,
    recordingMinutes,
    postedOn: date,
  };
}

function readerOf(landings: Record<string, string>): { readonly asked: string[]; read(agendaUrl: string): Promise<string> } {
  const asked: string[] = [];
  return {
    asked,
    read: async (agendaUrl: string): Promise<string> => {
      const clipId = new URL(agendaUrl).searchParams.get("clip_id") ?? "";
      asked.push(clipId);
      return landings[clipId] ?? "";
    },
  };
}

function redirectTo(location: string): StubResponse {
  return { status: 302, body: "", contentType: "text/html", headers: { location } };
}

describe("withoutRelistedClips", () => {
  it("leaves out the later posting whose agenda lands on the same event page, keeping the listing's order", async () => {
    const council = row("2023-03-28", "CITY COUNCIL REGULAR MEETING", "6075");
    const reposted = row("2023-03-28", IFFA, "7354");
    const first = row("2023-03-28", IFFA, "6076");
    const reader = readerOf({ "6076": EVENT_PAGE, "7354": EVENT_PAGE });

    expect(await withoutRelistedClips([council, reposted, first], reader.read)).toEqual([council, first]);
    expect(reader.asked).toEqual(["6076", "7354"]);
  });

  it("leaves out a later posting with no recording whose agenda lands on the page a recorded one's does", async () => {
    const recorded = row("2023-01-28", WORKSHOP, "1930", 357);
    const unrecorded = row("2023-01-28", WORKSHOP, "2232", 0);
    const reader = readerOf({ "1930": WORKSHOP_PDF, "2232": WORKSHOP_PDF });

    expect(await withoutRelistedClips([recorded, unrecorded], reader.read)).toEqual([recorded]);
  });

  it("keeps two recordings sharing an agenda document, and unrecorded rows beside an unrecorded or undated first posting", async () => {
    const pdf = "https://westminsterca.granicus.com/DocumentViewer.php?file=westminsterca_0d9b.pdf&view=1";
    const recordings = [row("2024-06-26", "OPEN SESSION", "743", 101), row("2024-06-26", "OPEN SESSION", "745", 96)];
    const bothUnrecorded = [row("2024-07-10", "SPECIAL MEETING", "750", 0), row("2024-07-10", "SPECIAL MEETING", "751", 0)];
    const noDuration = [row("2024-07-24", "SPECIAL MEETING", "760", null), row("2024-07-24", "SPECIAL MEETING", "761", 0)];
    const reader = readerOf({ "743": pdf, "745": pdf, "750": pdf, "751": pdf, "760": pdf, "761": pdf });
    const listing = [...recordings, ...bothUnrecorded, ...noDuration];

    expect(await withoutRelistedClips(listing, reader.read)).toEqual(listing);
  });

  it("keeps rows whose agendas land on different pages, on a placeholder event page or on a page naming no event", async () => {
    const onBase = [row("2022-12-13", "City Council Meeting", "2253"), row("2022-12-13", "City Council Meeting", "2254")];
    const placeholder = [row("2025-02-11", "CITY COUNCIL REGULAR MEETING", "7300"), row("2025-02-11", "CITY COUNCIL REGULAR MEETING", "7301")];
    const clipKeyed = [row("2024-07-31", "Placentia City Council Meeting", "612"), row("2024-07-31", "Placentia City Council Meeting", "613")];
    const unpublished = "https://irvine.granicus.com/GeneratedAgendaViewer.php?event_id=99999";
    const noEvent = "https://placentia.granicus.com/GeneratedAgendaViewer.php?view_id=4";
    const reader = readerOf({
      "2253": "https://dms.missionviejo.gov/OnBaseAgendaOnline/Meetings/ViewMeeting?id=8297&doctype=1",
      "2254": "https://dms.missionviejo.gov/OnBaseAgendaOnline/Meetings/ViewMeeting?id=8273&doctype=1",
      "7300": unpublished,
      "7301": unpublished,
      "612": noEvent,
      "613": noEvent,
    });
    const listing = [...onBase, ...placeholder, ...clipKeyed];

    expect(await withoutRelistedClips(listing, reader.read)).toEqual(listing);
  });

  it("reads no agenda for a row no other row shares a date and name with", async () => {
    const reader = readerOf({});
    const listing = [row("2023-03-28", IFFA, "6076"), row("2023-03-28", "CITY COUNCIL REGULAR MEETING", "6075")];

    expect(await withoutRelistedClips(listing, reader.read)).toEqual(listing);
    expect(reader.asked).toEqual([]);
  });

  it("matches the name without its case or surrounding space", async () => {
    const first = row("2026-07-28", "City Council Regular Meeting", "7465");
    const again = row("2026-07-28", "  CITY COUNCIL REGULAR MEETING ", "7470");
    const reader = readerOf({ "7465": EVENT_PAGE, "7470": EVENT_PAGE });

    expect(await withoutRelistedClips([again, first], reader.read)).toEqual([first]);
  });

  it("orders a row with no clip after the clips, reads no agenda for one that links none, and keeps one that does not open", async () => {
    const clipped = row("2025-01-14", IFFA, "6800");
    const unlinked = row("2025-01-14", IFFA, null);
    const gone = row("2025-01-14", IFFA, "6801");
    const reader = readerOf({ "6800": EVENT_PAGE });

    expect(await withoutRelistedClips([unlinked, gone, clipped], reader.read)).toEqual([unlinked, gone, clipped]);
    expect(reader.asked).toEqual(["6800", "6801"]);
  });

  it("raises what the reader raises, since a listing read in part is not observed", async () => {
    const listing = [row("2023-03-28", IFFA, "6076"), row("2023-03-28", IFFA, "7354")];
    await expect(
      withoutRelistedClips(listing, async () => {
        throw new Error("Granicus answered nothing");
      }),
    ).rejects.toThrow("Granicus answered nothing");
  });
});

describe("parseGranicusStructural relisted clips", () => {
  it("observes the relisted IFFA meeting once and resolves neither posting again", async () => {
    const view = "https://irvine.granicus.com/ViewPublisher.php?view_id=68";
    const eventPage = toPath(EVENT_PAGE);
    stub.setResponsesByPath(
      new Map<string, StubResponse>([
        [
          toPath(view),
          okHtml(
            `<html><body><table>
              <tr><td headers="Name">${IFFA}</td><td>March 28, 2023</td>
                <td><a href="/AgendaViewer.php?view_id=68&clip_id=7354">Agenda</a></td></tr>
              <tr><td headers="Name">${IFFA}</td><td>March 28, 2023</td>
                <td><a href="/AgendaViewer.php?view_id=68&clip_id=6076">Agenda</a></td></tr>
            </table></body></html>`,
          ),
        ],
        [toPath(agendaOf("6076")), redirectTo(eventPage)],
        [toPath(agendaOf("7354")), redirectTo(eventPage)],
        [eventPage, okHtml("<html><body>agenda</body></html>")],
      ]),
    );
    const observed: SourceObservation[] = [];
    const ctx = buildParserContext({
      httpClient: createRealHttpClient({ middleware: [rewriteGranicusToStub(stub.url)] }),
      getKnownPlatformKeys: async (_j: string, _b: string, observation: SourceObservation) => {
        observed.push(observation);
        return new Set([knownPlatformKeyMember(PlatformKeyType.GranicusClipId, "6076")]);
      },
    });

    const meetings = await parseGranicusStructural(
      { granicusSubdomain: "irvine", viewId: 68, jurisdiction: "irvine", bodySlug: "council" },
      ctx,
    );

    expect(observed).toEqual([
      {
        count: 1,
        candidateCount: 1,
        newestMeetingDate: "2023-03-28",
        sinceFloorCount: 1,
        recordingsSinceFloor: [{ member: "granicus_clip_id:6076", recording: "https://irvine.granicus.com/player/clip/6076?view_id=68" }],
        unfiled: [],
      },
    ]);
    expect(meetings).toEqual([]);
    expect(stub.recorded.map((request) => request.path)).toEqual([
      toPath(view),
      toPath(agendaOf("6076")),
      eventPage,
      toPath(agendaOf("7354")),
      eventPage,
    ]);
  });
});
